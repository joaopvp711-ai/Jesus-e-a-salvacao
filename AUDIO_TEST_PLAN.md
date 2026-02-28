# Audio Message Test Plan

Follow these steps to verify the quality and functionality of voice messages in the app.

## 1. Recording Quality Test
- [ ] Open the app on a mobile device and a PC.
- [ ] Click the **Microphone icon** in a chat.
- [ ] **Verification**:
    - [ ] A red recording bar should appear.
    - [ ] An audio visualizer (bars) should move in real-time as you speak.
    - [ ] The timer should count up correctly.
- [ ] Speak clearly for 10 seconds, then click **Send**.

## 2. Playback & UI Test
- [ ] Locate the sent voice message in the chat.
- [ ] **Verification**:
    - [ ] The message should look like a WhatsApp voice note (Play button, progress bar, duration).
    - [ ] Click the **Play button**.
    - [ ] The progress bar should move smoothly.
    - [ ] The timer should show the current playback time.
    - [ ] Audio should be clear with minimal background noise.

## 3. Cross-Platform Compatibility
- [ ] **PC to Mobile**: Send a voice message from PC and play it on Mobile.
- [ ] **Mobile to PC**: Send a voice message from Mobile and play it on PC.
- [ ] **Verification**:
    - [ ] Audio plays correctly on both ends.
    - [ ] No "User Gesture" errors (if audio is blocked, use the "Fix Audio" button during calls, or just click Play for messages).

## 4. Compression & Speed
- [ ] Record a 1-minute message.
- [ ] **Verification**:
    - [ ] The message should send almost instantly (file size should be ~500KB for 1 minute at 64kbps).
    - [ ] Audio quality remains natural and intelligible.

## 5. Troubleshooting
- If you cannot hear audio:
    - Click the **Play** button again (sometimes browsers require a second click to resume the AudioContext).
    - Check the **Diagnostics (Shield icon)** to verify microphone permissions.
    - Ensure your device is not on silent/vibrate mode.
