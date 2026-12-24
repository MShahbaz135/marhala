import { brand, theme } from '@freight/brand';
import type { ExpoConfig } from 'expo/config';

const reason = {
  camera: `${brand.name.en} uses the camera to scan packages and take delivery photos.`,
  location: `${brand.name.en} shows the truck on the map while you are on a trip. Nothing is sent when you have no trip.`,
};
/** The name, colours and texts come from packages/brand. Change the two IDs before the first release in a store: they can never change after it. */
export default {
  name: brand.name.en, slug: 'freight-mobile', scheme: 'freight', version: '0.1.0', orientation: 'portrait', userInterfaceStyle: 'light', icon: './assets/icon.png', backgroundColor: theme.color.ground,
  ios: { bundleIdentifier: 'com.example.freight', supportsTablet: true, infoPlist: { UIBackgroundModes: ['location'], ITSAppUsesNonExemptEncryption: false } },
  android: {
    package: 'com.example.freight', adaptiveIcon: { foregroundImage: './assets/icon-front.png', backgroundColor: theme.color.accent },
    permissions: ['CAMERA', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'ACCESS_BACKGROUND_LOCATION', 'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_LOCATION', 'POST_NOTIFICATIONS'],
  },
  web: { bundler: 'metro', output: 'single', favicon: './assets/icon.png' },
  plugins: [
    'expo-router', 'expo-font', 'expo-secure-store', 'expo-sqlite', 'expo-localization',
    ['expo-splash-screen', { image: './assets/icon-front.png', imageWidth: 160, backgroundColor: theme.color.accent }],
    ['expo-camera', { cameraPermission: reason.camera, recordAudioAndroid: false }],
    ['expo-location', { locationAlwaysAndWhenInUsePermission: reason.location, locationWhenInUsePermission: reason.location, isIosBackgroundLocationEnabled: true, isAndroidBackgroundLocationEnabled: true, isAndroidForegroundServiceEnabled: true }],
  ],
  experiments: { typedRoutes: false },
} satisfies ExpoConfig;
