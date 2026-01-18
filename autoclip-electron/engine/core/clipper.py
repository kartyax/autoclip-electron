import ffmpeg
from pathlib import Path
import os
from typing import List, Dict, Optional

from .progress import ProgressEmitter
from .logger import StructuredLogger


class VideoClipper:
    """Clip video segments using FFmpeg"""

    def __init__(self, output_dir: str = "./output", config: Optional[Dict] = None):
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(exist_ok=True)
        self.config = config or {}
        self.logger = StructuredLogger().get_logger()
        self.project_name = "Untitled"
        self.enable_crop = self.config.get('enable_crop', True)
        
        # Determine aspect ratio and target resolution
        self.aspect_ratio_str = self.config.get('aspect', "9:16")
        
        if self.aspect_ratio_str == "1:1":
            self.target_width = 1080
            self.target_height = 1080
            self.target_ratio_val = 1.0
        elif self.aspect_ratio_str == "16:9":
            self.target_width = 1920
            self.target_height = 1080
            self.target_ratio_val = 16/9
        else: # Default 9:16
            self.target_width = 1080
            self.target_height = 1920
            self.target_ratio_val = 9/16

        # Subtitle settings
        from .subtitle import SubtitleGenerator
        self.subtitle_generator = SubtitleGenerator(self.config.get('subtitle', {}))

    def create_clips(self, video_path: str, highlights: List[Dict],
                    transcription_segments: Optional[List[Dict]] = None) -> List[str]:
        """Create video clips from highlights with optional subtitles"""
        video_file = Path(video_path)
        clips = []

        total_clips = len(highlights)
        self.logger.info(f"Creating {total_clips} video clips")

        subtitle_enabled = self.config.get('subtitle', {}).get('enabled', True)

        for i, highlight in enumerate(highlights):
            clip_path = self._create_clip_with_subtitle(video_file, highlight, i + 1,
                                                       transcription_segments if subtitle_enabled else None)
            if clip_path:
                clips.append(clip_path)
                # Emit clip creation event
                duration = int(highlight['end'] - highlight['start'])
                ProgressEmitter.emit_clip(clip_path, duration)

            ProgressEmitter.emit_progress("creating_clips",
                                         int((i + 1) / total_clips * 100),
                                         current_clip=i + 1,
                                         total_clips=total_clips)

        self.logger.info(f"Created {len(clips)} clips successfully")
        return clips

    def _create_clip_with_subtitle(self, video_path: Path, highlight: Dict, clip_number: int,
                                  transcription_segments: Optional[List[Dict]] = None) -> Optional[str]:
        """Create single video clip with 16:9 cropping and optional subtitles"""
        start_time = highlight['start']
        duration = min(highlight['end'] - highlight['start'],
                      self.config.get('clip_duration', 30))

        # Clean project name for filename (remove invalid characters)
        clean_name = "".join(c for c in self.project_name if c.isalnum() or c in (' ', '-', '_')).strip()
        clean_name = clean_name.replace(' ', '_')  # Replace spaces with underscores
        
        # New format: ProjectName_001.mp4 (no timestamp)
        clip_filename = f"{clean_name}_{clip_number:03d}.mp4"
        clip_path = self.output_dir / clip_filename

        try:
            ProgressEmitter.emit_progress("cropping", 0, aspect=self.aspect_ratio_str)

            # Create temporary clip path for initial processing
            temp_clip_path = self.output_dir / f"temp_{clip_filename}"

            # Check if crop is enabled
            self.logger.info(f"[DEBUG] enable_crop value: {self.enable_crop}")  # Debug
            
            if self.enable_crop:
                # Try cropped clip first, fallback to simple clip if fails
                self.logger.info(f"Crop ENABLED for clip {clip_number}, creating cropped clip")
                crop_success = self._try_create_cropped_clip(video_path, start_time, duration, temp_clip_path)
                
                if not crop_success:
                    # Fallback: create simple clip without crop
                    self.logger.warning(f"Crop failed for clip {clip_number}, using fallback (no crop)")
                    crop_success = self._create_simple_clip(video_path, start_time, duration, temp_clip_path)
            else:
                # Crop disabled, create simple clip directly (faster)
                self.logger.info(f"Crop DISABLED for clip {clip_number}, creating simple clip")
                crop_success = self._create_simple_clip(video_path, start_time, duration, temp_clip_path)
            
            if not crop_success:
                ProgressEmitter.emit_error(f"Failed to create clip {clip_number}")
                return None

            ProgressEmitter.emit_progress("cropping", 100, aspect=self.aspect_ratio_str)
            self.logger.info(f"Created clip: {clip_filename}")

            # Handle subtitles if transcription is provided
            if transcription_segments:
                clip_start = start_time
                clip_end = start_time + duration

                # Generate subtitles for this clip
                subtitles = self.subtitle_generator.generate_subtitles_for_clip(
                    transcription_segments, clip_start, clip_end
                )

                if subtitles:
                    # Burn subtitles into the clip
                    success = self.subtitle_generator.burn_subtitles_into_clip(
                        str(temp_clip_path), str(clip_path), subtitles
                    )
                    if success:
                        self.logger.info(f"Burned {len(subtitles)} subtitles into {clip_filename}")
                    else:
                        # If burning failed, copy temp file to final
                        temp_clip_path.replace(clip_path)
                        self.logger.warning(f"Failed to burn subtitles, using clip without subtitles")
                else:
                    # No subtitles generated, just rename temp file
                    temp_clip_path.replace(clip_path)
            else:
                # No transcription, just rename temp file
                temp_clip_path.replace(clip_path)

            # Clean up temp file if it still exists
            if temp_clip_path.exists():
                temp_clip_path.unlink()

            return str(clip_path)

        except Exception as e:
            error_msg = f"Clip creation error: {str(e)}"
            ProgressEmitter.emit_error(f"Failed to create clip {clip_number}: {error_msg}")
            self.logger.error(error_msg)
            return None

    def _try_create_cropped_clip(self, video_path: Path, start_time: float, 
                                  duration: float, output_path: Path) -> bool:
        """Try to create a cropped clip. Returns True on success, False on failure."""
        try:
            # Input stream
            stream = ffmpeg.input(str(video_path), ss=start_time, t=duration)

            # Apply crop filter (with Smart Face Tracking)
            crop_filter = self._get_crop_filter(str(video_path), stream, start_time, duration)

            # Chain scale and pad filters in the complex filtergraph (not as simple vf)
            # This avoids the "simple and complex filtering cannot be used together" error
            video_filter = crop_filter.filter(
                'scale', 
                self.target_width, 
                self.target_height, 
                force_original_aspect_ratio='decrease'
            ).filter(
                'pad',
                self.target_width,
                self.target_height,
                '(ow-iw)/2',
                '(oh-ih)/2'
            )

            # Output with complete video filter chain
            output_stream = ffmpeg.output(
                video_filter,
                str(output_path),
                vcodec=self.config.get('video_codec', 'libx264'),
                acodec='aac',
                preset=self.config.get('preset', 'fast'),
                crf=self.config.get('crf', 23)
            )

            # Run FFmpeg - no quiet=True so we can see errors
            ffmpeg.run(output_stream, overwrite_output=True)
            return True
            
        except ffmpeg.Error as e:
            error_msg = e.stderr.decode() if e.stderr else str(e)
            self.logger.warning(f"Cropped clip creation failed: {error_msg}")
            return False

    def _create_simple_clip(self, video_path: Path, start_time: float,
                            duration: float, output_path: Path) -> bool:
        """Create a simple clip without cropping (fallback method)."""
        try:
            stream = ffmpeg.input(str(video_path), ss=start_time, t=duration)
            
            output_stream = ffmpeg.output(
                stream,
                str(output_path),
                vcodec=self.config.get('video_codec', 'libx264'),
                acodec='aac',
                preset=self.config.get('preset', 'fast'),
                crf=self.config.get('crf', 23)
            )

            # Run FFmpeg - no quiet=True so we can see errors
            ffmpeg.run(output_stream, overwrite_output=True)
            self.logger.info(f"Created fallback clip (no crop): {output_path.name}")
            return True
            
        except ffmpeg.Error as e:
            error_msg = e.stderr.decode() if e.stderr else str(e)
            self.logger.error(f"Fallback clip creation failed: {error_msg}")
            return False

    def _detect_faces(self, video_path: str, start_time: float, duration: float) -> Optional[int]:
        """
        Detect face center X position in the video segment using MediaPipe.
        Returns the average X position of the main face, or None if no face detected.
        """
        try:
            import cv2
            import mediapipe as mp
            import numpy as np
            if not hasattr(mp, 'solutions'):
                self.logger.warning("MediaPipe installation found but 'solutions' attribute is missing. Reinstall mediapipe.")
                return None
        except ImportError:
            self.logger.warning("MediaPipe or OpenCV not installed. Skipping face detection.")
            return None

        # Initialize MediaPipe Face Detection
        mp_face_detection = mp.solutions.face_detection
        face_detection = mp_face_detection.FaceDetection(model_selection=1, min_detection_confidence=0.5)

        cap = cv2.VideoCapture(video_path)
        if not cap.isOpened():
            return None

        # Sample frames (every 1 second)
        fps = cap.get(cv2.CAP_PROP_FPS) or 30
        start_frame = int(start_time * fps)
        total_frames = int(duration * fps)
        
        # Limit sampling to avoid performance hit (max 30 samples per clip to improve precision)
        # Sample every 0.2 seconds (5 FPS analysis)
        step = max(1, int(fps * 0.2))
        
        face_centers = []
        
        for frame_idx in range(start_frame, start_frame + total_frames, step):
            cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
            success, image = cap.read()
            if not success:
                continue

            image_rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
            results = face_detection.process(image_rgb)

            if results.detections:
                # Assume the biggest face is the main speaker
                main_face = max(results.detections, key=lambda d: d.location_data.relative_bounding_box.width * d.location_data.relative_bounding_box.height)
                bbox = main_face.location_data.relative_bounding_box
                
                # Calculate center X (relative 0.0-1.0)
                center_x = bbox.xmin + (bbox.width / 2)
                face_centers.append(center_x)

        cap.release()
        face_detection.close()

        if not face_centers:
            return None

        # Use Median to be robust against outliers (sudden movements)
        import statistics
        return statistics.median(face_centers)

    def _get_crop_filter(self, video_path: str, stream, start_time: float = 0, duration: float = 0):
        """Get crop filter based on Smart Face Tracking or center crop logic"""
        # Get video info to calculate crop
        probe = ffmpeg.probe(video_path)
        video_stream = next(s for s in probe['streams'] if s['codec_type'] == 'video')
        width = int(video_stream['width'])
        height = int(video_stream['height'])

        # Calculate crop dimensions based on target ratio
        current_ratio = width / height

        # Logic to maximize crop area while maintaining aspect ratio
        if current_ratio > self.target_ratio_val:
            # Video is wider than target, crop width (height is limiting factor)
            crop_height = height
            crop_width = int(height * self.target_ratio_val)
        else:
            # Video is taller than target, crop height (width is limiting factor)
            crop_width = width
            crop_height = int(width / self.target_ratio_val)
            
        # Ensure dimensions are even
        if crop_width % 2 != 0: crop_width -= 1
        if crop_height % 2 != 0: crop_height -= 1

        # --- SMART CROP LOGIC ---
        
        # Default: Center Crop
        center_x_pixel = width // 2
        
        # Only perform face tracking if we are cropping horizontally (Wider -> Narrower)
        # and checking if duration > 0 is valid
        if current_ratio > self.target_ratio_val and duration > 0:
            ProgressEmitter.emit_progress("detecting_faces", 0)
            self.logger.info("Running Smart Face Detection for optimal crop...")
            
            face_x_rel = self._detect_faces(video_path, start_time, duration)
            
            if face_x_rel is not None:
                self.logger.info(f"Face detected at relative X: {face_x_rel:.2f}")
                center_x_pixel = int(face_x_rel * width)
            else:
                 self.logger.info("No face detected, falling back to Center Crop")
            
            ProgressEmitter.emit_progress("detecting_faces", 100)

        # Calculate coordinates ensuring crop stays within bounds
        x = center_x_pixel - (crop_width // 2)
        
        # Clamp X to be within video boundaries
        x = max(0, min(x, width - crop_width))
        
        # Y is always centered (height is full or crop height centered)
        y = (height - crop_height) // 2
        
        self.logger.info(f"Cropping video: {width}x{height} -> {crop_width}x{crop_height} at ({x},{y}) (Aspect: {self.aspect_ratio_str})")

        return stream.crop(x, y, crop_width, crop_height)