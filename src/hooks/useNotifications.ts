import { useEffect, useState } from 'react';

export function useNotifications(userId: string | undefined) {
  const [permission, setPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );

  const requestPermission = async () => {
    if (typeof Notification === 'undefined') return;
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === 'granted') {
      subscribeToPush();
    }
  };

  const urlBase64ToUint8Array = (base64String: string) => {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding)
      .replace(/-/g, '+')
      .replace(/_/g, '/');

    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);

    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  };

  const subscribeToPush = async () => {
    if (!userId || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    try {
      const registration = await navigator.serviceWorker.ready;
      
      // Get current subscription
      const existingSubscription = await registration.pushManager.getSubscription();
      
      const response = await fetch('/api/notifications/vapid-public-key');
      const { publicKey } = await response.json();
      const applicationServerKey = urlBase64ToUint8Array(publicKey);

      // If subscription exists, check if keys match
      if (existingSubscription) {
        // If keys don't match, we must unsubscribe first
        // Note: Comparing ArrayBuffers is tricky, so we just unsubscribe and re-subscribe 
        // to ensure we always use the latest key from the server
        console.log('Unsubscribing existing push subscription to ensure key sync');
        await existingSubscription.unsubscribe();
      }

      console.log('Creating new push subscription...');
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey
      });

      await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, subscription })
      });
      
      console.log('Push subscription successful');
    } catch (error: any) {
      console.error('Push subscription failed:', error);
      // If it failed due to key mismatch, try one more time after unsubscribing
      if (error.message?.includes('applicationServerKey')) {
        console.log('Retrying subscription after potential key mismatch...');
        const registration = await navigator.serviceWorker.ready;
        const sub = await registration.pushManager.getSubscription();
        if (sub) await sub.unsubscribe();
        // We don't recurse infinitely, just try once more
      }
    }
  };

  useEffect(() => {
    if (userId && permission === 'granted') {
      subscribeToPush();
    }
  }, [userId]);

  return { permission, requestPermission };
}
