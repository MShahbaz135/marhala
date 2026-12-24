import { File, Paths } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
/** A photo is made smaller and moved out of the cache, because it may wait for days until there is a connection. */
export async function keepPhoto(uri: string): Promise<string> {
  const small = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1600 } }], { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG });
  return keep(small.uri, 'jpg');
}
export function keep(uri: string, ext: 'jpg' | 'png'): string { const to = new File(Paths.document, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`); new File(uri).move(to); return to.uri; }
export function forget(uri: string) { try { new File(uri).delete(); } catch { /* it is gone already */ } }
