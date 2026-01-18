"""
Test script for Karaoke-style subtitles
"""
import ffmpeg
import sys
from pathlib import Path

# Add engine to path
sys.path.insert(0, str(Path(__file__).parent))

from core.subtitle import SubtitleGenerator

BASE_DIR = Path(__file__).parent
TEMP_DIR = BASE_DIR / "temp"
OUTPUT_DIR = BASE_DIR / "output"
VIDEO_FILE = TEMP_DIR / "5 MENIT YG MENGUBAH HIDUP.mp4"

# Simulated subtitle data WITH word-level timestamps (like from faster-whisper)
SUBTITLES_WITH_WORDS = [
    {
        'text': 'Ini adalah tes karaoke style',
        'start': 0.0,
        'end': 3.0,
        'is_highlight': False,
        'words': [
            {'word': 'Ini', 'start': 0.0, 'end': 0.4},
            {'word': 'adalah', 'start': 0.5, 'end': 1.0},
            {'word': 'tes', 'start': 1.1, 'end': 1.5},
            {'word': 'karaoke', 'start': 1.6, 'end': 2.2},
            {'word': 'style', 'start': 2.3, 'end': 2.9},
        ]
    },
    {
        'text': 'Kata demi kata menyala',
        'start': 3.2,
        'end': 5.0,
        'is_highlight': True,
        'words': [
            {'word': 'Kata', 'start': 3.2, 'end': 3.5},
            {'word': 'demi', 'start': 3.6, 'end': 3.9},
            {'word': 'kata', 'start': 4.0, 'end': 4.3},
            {'word': 'menyala', 'start': 4.4, 'end': 4.9},
        ]
    }
]

def test_karaoke():
    print(f"Testing Karaoke on: {VIDEO_FILE}")
    
    if not VIDEO_FILE.exists():
        print("Error: Video file not found!")
        return

    # 1. Create 6s snippet first
    print("Creating 6s snippet...")
    snippet_path = TEMP_DIR / "snippet_karaoke.mp4"
    ffmpeg.input(str(VIDEO_FILE), ss=0, t=6).output(str(snippet_path), c='copy').run(overwrite_output=True, quiet=True)

    # 2. Initialize subtitle generator
    config = {
        'style': 'tiktok',
        'uppercase': True
    }
    generator = SubtitleGenerator(config)
    
    # 3. Generate ASS file
    print("Generating Karaoke ASS file...")
    output_video = str(OUTPUT_DIR / "test_karaoke_output.mp4")
    ass_path = generator.generate_karaoke_ass(SUBTITLES_WITH_WORDS, output_video)
    print(f"ASS file created: {ass_path}")
    
    # Print ASS content for debugging
    with open(ass_path, 'r') as f:
        print("\n--- ASS Content ---")
        print(f.read())
        print("--- End ASS ---\n")
    
    # 4. Burn using ass filter
    print("Burning karaoke subtitles...")
    ass_escaped = ass_path.replace('\\', '/').replace(':', '\\:')
    
    try:
        stream = ffmpeg.input(str(snippet_path))
        stream = ffmpeg.output(stream, output_video, vf=f"ass='{ass_escaped}'", vcodec='libx264', acodec='aac')
        ffmpeg.run(stream, overwrite_output=True, capture_stderr=True)
        print(f"\nSuccess! Check output at: {output_video}")
        
    except ffmpeg.Error as e:
        print("\nFFMPEG ERROR:")
        print(e.stderr.decode('utf-8'))

if __name__ == "__main__":
    test_karaoke()
