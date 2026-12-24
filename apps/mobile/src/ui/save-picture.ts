import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { keep } from '@/lib/files';
export async function savePicture(box: RefObject<ComponentRef<typeof View> | null>, _strokes: [number, number][][], _size: { w: number; h: number }) { return keep(await captureRef(box, { format: 'png', result: 'tmpfile' }), 'png'); }
