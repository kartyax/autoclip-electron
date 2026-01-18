#!/usr/bin/env python3
"""
Simplified Pipeline Test
Tests core functionality without heavy dependencies
"""

import sys
import json
import time

def emit_ipc(data):
    """Emit IPC event to parent process"""
    print(f"IPC_EVENT:{json.dumps(data)}", flush=True)

def test_pipeline():
    """Test basic pipeline flow"""
    
    # Test 1: Startup
    emit_ipc({"type": "log", "level": "INFO", "message": "Starting AutoClip Engine Test"})
    emit_ipc({"type": "state", "status": "started"})
    time.sleep(0.5)
    
    # Test 2: Progress events
    steps = [
        ("resolving_input", 0, "Input resolution"),
        ("downloading", 25, "Downloading video"),
        ("downloading", 50, "Download progress"),
        ("downloading", 100, "Download complete"),
        ("extracting_audio", 30, "Extracting audio"),
        ("extracting_audio", 100, "Audio extracted"),
        ("transcribing", 40, "Transcribing audio"),
        ("transcribing", 100, "Transcription complete"),
        ("detecting_highlights", 60, "Detecting highlights"),
        ("extracting_clips", 80, "Extracting clips"),
        ("burning_subtitles", 90, "Burning subtitles"),
    ]
    
    for step, percent, desc in steps:
        emit_ipc({
            "type": "progress",
            "step": step,
            "percent": percent
        })
        emit_ipc({
            "type": "log",
            "level": "INFO",
            "message": desc
        })
        time.sleep(0.3)
    
    # Test 3: Clip generation
    for i in range(2):
        clip_path = f"./test_output/clip_{i+1}.mp4"
        emit_ipc({
            "type": "clip",
            "file": clip_path,
            "duration": 30,
            "index": i
        })
        emit_ipc({
            "type": "log",
            "level": "INFO",
            "message": f"Clip {i+1} created: {clip_path}"
        })
        time.sleep(0.2)
    
    # Test 4: Subtitle events
    emit_ipc({
        "type": "subtitle",
        "clip": "global",
        "subtitle": "./test_output/subtitles.srt"
    })
    
    # Test 5: Completion
    emit_ipc({
        "type": "complete",
        "status": "success",
        "result": {
            "clips": [
                "./test_output/clip_1.mp4",
                "./test_output/clip_2.mp4"
            ],
            "total": 2
        }
    })
    emit_ipc({
        "type": "log",
        "level": "INFO",
        "message": "Pipeline test completed successfully!"
    })
    
    print("TEST PASSED: All IPC events emitted successfully", file=sys.stderr)
    return 0

if __name__ == "__main__":
    try:
        sys.exit(test_pipeline())
    except Exception as e:
        emit_ipc({
            "type": "error",
            "message": f"Test failed: {str(e)}"
        })
        print(f"TEST FAILED: {e}", file=sys.stderr)
        sys.exit(1)
