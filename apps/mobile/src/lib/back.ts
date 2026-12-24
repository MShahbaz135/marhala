import { router, type Href } from 'expo-router';
/** After the app starts again (for example with another language) there is no page to go back to: then the page above opens. */
export const goBack = (above: Href = '/') => router.canGoBack() ? router.back() : router.replace(above);
