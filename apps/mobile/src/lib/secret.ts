import * as SecureStore from 'expo-secure-store';
/** The sign-in key, in the protected storage of the phone. Readable while the screen is locked, because the GPS sends then too. */
const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
export const secret = { get: () => SecureStore.getItem('refresh', options), set: (v: string) => SecureStore.setItem('refresh', v, options), remove: () => SecureStore.deleteItemAsync('refresh') };
