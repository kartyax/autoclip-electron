import sys
import os

# Add the engine directory to sys.path
sys.path.append(os.path.join(os.path.dirname(__file__), '..'))

def test_imports():
    print("Testing imports...")
    try:
        import torch
        print("✅ torch imported")
    except ImportError as e:
        print(f"❌ torch failed to import: {e}")
        sys.exit(1)

    try:
        import whisper
        print("✅ whisper imported")
    except ImportError as e:
        print(f"❌ whisper failed to import: {e}")
        sys.exit(1)

    try:
        import cv2
        print("✅ opencv-python imported")
    except ImportError as e:
        print(f"❌ opencv-python failed to import: {e}")
        sys.exit(1)
        
    print("All core dependencies imported successfully.")

if __name__ == "__main__":
    test_imports()
