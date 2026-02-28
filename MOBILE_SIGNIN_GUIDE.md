# Mobile Google Sign-In Troubleshooting Guide

If your mobile app (React Native, Flutter, or Native) is getting stuck on a loading screen after Google Sign-In, follow this checklist to identify and fix the issue.

## 1. Verify SDK Initialization
Ensure the SDK is initialized before calling any sign-in methods.

### React Native (Example)
```javascript
import { GoogleSignin } from '@react-native-google-signin/google-signin';

GoogleSignin.configure({
  webClientId: 'YOUR_WEB_CLIENT_ID.apps.googleusercontent.com', // MUST be the "Web Client ID" from Google Console
  offlineAccess: true, 
});
```
**Common Pitfall:** Using the Android/iOS Client ID instead of the **Web Client ID** in the `configure` method. Even for mobile apps, the `webClientId` is often required to get an `idToken`.

## 2. Verify Credentials (Android)
Android is strict about SHA1 fingerprints.

1. **Get your SHA1**:
   - Open terminal in your `android/` folder.
   - Run: `./gradlew signingReport`
   - Look for the `SHA1` under the `debug` or `release` variant.
2. **Update Google Console**:
   - Go to [Google Cloud Console](https://console.cloud.google.com/apis/credentials).
   - Ensure the **Android Client ID** has the exact **Package Name** (from `AndroidManifest.xml`) and the **SHA1 fingerprint** you found above.
   - **Note**: If you are using Google Play App Signing, you must also add the SHA1 from the Play Console's "App Integrity" section.

## 3. Verify Credentials (iOS)
1. **Bundle ID**: Ensure the Bundle ID in Google Console matches your Xcode project exactly.
2. **URL Schemes**: 
   - Open Xcode -> Info tab -> URL Types.
   - Add a new URL Type.
   - Set "URL Schemes" to your **REVERSED_CLIENT_ID** (found in `GoogleService-Info.plist`).
   - Example: `com.googleusercontent.apps.123456789-abcdef...`

## 4. Handle Callbacks & Permissions
If the app "keeps loading," it usually means the promise never resolves or rejects, or an error is being swallowed.

### Proper Error Handling (React Native)
```javascript
try {
  await GoogleSignin.hasPlayServices();
  const userInfo = await GoogleSignin.signIn();
  console.log("Sign-In Success:", userInfo);
  
  // TRANSITION: Move to main screen
  navigation.replace('MainApp'); 
} catch (error) {
  if (error.code === statusCodes.SIGN_IN_CANCELLED) {
    console.log("User cancelled the login flow");
  } else if (error.code === statusCodes.IN_PROGRESS) {
    console.log("Operation (e.g. sign in) is already in progress");
  } else if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
    console.log("Play services not available or outdated");
  } else {
    console.error("Detailed Sign-In Error:", error);
    // ALERT: Show user the error so it doesn't just "keep loading"
    Alert.alert("Login Error", error.message);
  }
} finally {
  setIsLoading(false); // Ensure loading state is reset
}
```

## 5. Debugging "Stuck" States
- **Check `statusCodes.IN_PROGRESS`**: If you try to sign in while a previous attempt is still active, it will hang. Always check if a sign-in is already happening.
- **Network Issues**: Ensure the device has internet.
- **Google Play Services**: On Android emulators, ensure you are using an image with "Google Play" support.
- **Logs**: Use `adb logcat` (Android) or Xcode Console (iOS) to see system-level errors that might not reach your JavaScript code.
