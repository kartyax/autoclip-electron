import sys
print(f"Python executable: {sys.executable}")
print(f"Sys path: {sys.path}")
try:
    import ffmpeg
    print("FFmpeg imported successfully")
except ImportError as e:
    print(f"Error importing ffmpeg: {e}")
