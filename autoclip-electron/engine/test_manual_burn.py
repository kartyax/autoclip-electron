
import ffmpeg
import os
import sys
from pathlib import Path

# Setup paths
BASE_DIR = Path(__file__).parent
TEMP_DIR = BASE_DIR / "temp"
OUTPUT_DIR = BASE_DIR / "output"
VIDEO_FILE = TEMP_DIR / "5 MENIT YG MENGUBAH HIDUP.mp4"
OUTPUT_FILE = OUTPUT_DIR / "test_subtitle_burn.mp4"

# Dummy Subtitles
SUBTITLES = [
    {"start": 0.5, "end": 2.0, "text": "Ini adalah tes subtitle", "is_highlight": False},
    {"start": 2.2, "end": 3.5, "text": "GAYA TIKTOK KEREN 🔥", "is_highlight": True},
    {"start": 3.7, "end": 4.8, "text": "Semoga berhasil!", "is_highlight": False}
]

def generate_srt(subtitles, srt_path):
    with open(srt_path, 'w', encoding='utf-8') as f:
        for i, sub in enumerate(subtitles, 1):
            s = sub['start']
            e = sub['end']
            
            # Format time 00:00:00,000
            def fmt(t):
                h = int(t // 3600)
                m = int((t % 3600) // 60)
                sec = int(t % 60)
                ms = int((t % 1) * 1000)
                return f"{h:02d}:{m:02d}:{sec:02d},{ms:03d}"
            
            f.write(f"{i}\n{fmt(s)} --> {fmt(e)}\n{sub['text']}\n\n")
    return srt_path

def test_burn():
    print(f"Testing burn on: {VIDEO_FILE}")
    
    if not VIDEO_FILE.exists():
        print("Error: Video file not found!")
        return

    # 1. Create 5s clip first
    print("Creating 5s snippet...")
    snippet_path = TEMP_DIR / "snippet.mp4"
    ffmpeg.input(str(VIDEO_FILE), ss=0, t=5).output(str(snippet_path), c='copy').run(overwrite_output=True, quiet=True)

    # 2. Create SRT
    print("Creating SRT...")
    srt_path = TEMP_DIR / "test_subs.srt"
    generate_srt(SUBTITLES, srt_path)
    
    # Escape path
    srt_path_str = str(srt_path).replace('\\', '/').replace(':', '\\:')
    
    # 3. Burn
    print("Burning subtitles...")
    
    style = (
        "Fontname=Arial Black,"
        "Fontsize=22,"
        "PrimaryColour=&H00FFFFFF,"
        "OutlineColour=&H00000000,"
        "BorderStyle=1,"
        "Outline=3,"
        "Shadow=0,"
        "Bold=-1,"
        "Alignment=2,"
        "MarginV=50"
    )
            
    vf = f"subtitles='{srt_path_str}':force_style='{style}'"
    
    try:
        stream = ffmpeg.input(str(snippet_path))
        stream = ffmpeg.output(stream, str(OUTPUT_FILE), vf=vf, vcodec='libx264', acodec='aac')
        
        # Run verbose to see errors
        ffmpeg.run(stream, overwrite_output=True, capture_stderr=True)
        print(f"Success! Check output at: {OUTPUT_FILE}")
        
    except ffmpeg.Error as e:
        print("\nFATAL ERROR DURING FLAMING:")
        print(e.stderr.decode('utf-8'))

if __name__ == "__main__":
    test_burn()
