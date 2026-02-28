# Media & File Sending Troubleshooting Guide

If you are experiencing issues with audio, video, or file sending in the mobile app, follow this step-by-step guide.

## 1. Check Permissions
The app requires microphone, camera, and notification permissions to function correctly.

1.  **Open the App**: Go to the main chat screen.
2.  **Open Diagnostics**: Click the **Shield icon** (Diagnostics) in the top header.
3.  **Verify Hardware**: Check the "Hardware Status" section. It should show "available" for both Microphone and Camera.
4.  **Grant Permissions**: If the status is "not found" or "denied," ensure you have granted permission in your mobile browser settings.
    *   **iOS**: Settings -> Safari -> Microphone/Camera -> Allow.
    *   **Android**: Chrome -> Settings -> Site Settings -> Microphone/Camera -> Allow.

## 2. Test & Select Audio Output
If you cannot hear anything during calls or playback:

1.  **Fix Audio Button**: During a call, click the **Emerald Volume Icon (Speaker)**. This manually triggers the browser to play the incoming audio stream, which is often blocked by mobile browsers' autoplay protections.
2.  **Speaker Test**: In the Diagnostics menu, click **"Test Speaker Output."** You should hear a 440Hz beep.
2.  **Output Device**: In the Diagnostics menu, check the **"Audio Output"** dropdown. Ensure the correct device (Speaker, Headphones, or Bluetooth) is selected. 
    *   *Note: If your device isn't listed, ensure it is connected to your system and try refreshing the app.*
3.  **Silent Mode**: Ensure your phone is not in "Silent Mode" or "Do Not Disturb."
4.  **Volume**: Check that your media volume is turned up.

## 3. Fix "Stuck" Audio or App Issues
If audio is still silent or the app feels "stuck":

1.  **Audio Context Resume**: I have implemented an "Audio Context Resume" on every play button and call button. If audio is still silent, try clicking the "Play" button on an audio message again.
2.  **Reset App**: If the app is behaving strangely, use the **"Reset App & Clear Cache"** button in the Diagnostics menu. This will:
    *   Clear local storage.
    *   Unregister the Service Worker (clearing the cache).
    *   Refresh the page.
    *   *You will need to log in again after this.*
3.  **Reinstall/Update**: Since this is a Web App, "reinstalling" means clearing your browser cache for this site or removing it from your "Home Screen" and re-adding it.

## 4. Troubleshooting File & Audio Sending
If sending files or voice recordings fails:

1.  **File Size**: I have increased the server limit to **50MB**, but for stability, I recommend keeping files under **20MB**.
2.  **Test Pipeline**: In the Diagnostics menu, click **"Test File Sending."** This sends a small dummy file to verify that the connection to the server is working.
3.  **Network**: Large files require a stable connection. If you are on a weak cellular signal, try switching to Wi-Fi.

## 5. Verification Tests
After applying these steps, perform these tests:
1.  **Self-Call**: Use the "Voice Call" button to see if you can hear the local feedback (if applicable) or if the call connects.
2.  **Voice Message**: Record a 3-second voice message and play it back to yourself.
3.  **File Upload**: Upload a small image or text file.

## 6. Logs
If problems persist, open the **"Debug Console"** (from the login screen or settings) and look for `[ERR]` tags related to `getUserMedia`, `WebRTC`, or `Socket.io`.
