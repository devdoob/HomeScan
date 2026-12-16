import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { newId } from './models';

const SIZE = 900;

/**
 * Takes, squares, shrinks and stores item photos.
 * On the phone a photo is a file in the app's private folder; in a browser it is a data URL.
 */
@Injectable({ providedIn: 'root' })
export class Photos {
  /** Returns a square JPEG data URL, or null if the owner cancelled. */
  async pick(source: 'camera' | 'gallery'): Promise<string | null> {
    let dataUrl: string | null;
    if (Capacitor.isNativePlatform()) {
      try {
        const p = await Camera.getPhoto({
          resultType: CameraResultType.DataUrl,
          source: source === 'camera' ? CameraSource.Camera : CameraSource.Photos,
          quality: 85,
          width: 1600,
          correctOrientation: true,
        });
        dataUrl = p.dataUrl ?? null;
      } catch {
        return null; // cancelled or permission denied
      }
    } else {
      dataUrl = await this.pickInBrowser(source);
    }
    return dataUrl ? this.square(dataUrl) : null;
  }

  private pickInBrowser(source: 'camera' | 'gallery'): Promise<string | null> {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      if (source === 'camera') input.setAttribute('capture', 'environment');
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return resolve(null);
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      };
      input.oncancel = () => resolve(null);
      input.click();
    });
  }

  /** Centre-crop to a square and shrink, so storage stays small. */
  private async square(dataUrl: string): Promise<string> {
    const img = await this.loadImage(dataUrl);
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.min(SIZE, side);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  }

  /** Stores a data URL and returns the reference to keep in the item. */
  async save(dataUrl: string): Promise<string> {
    if (!Capacitor.isNativePlatform()) return dataUrl;
    const path = `photos/${newId()}.jpg`;
    const res = await Filesystem.writeFile({
      path,
      data: dataUrl.split(',')[1],
      directory: Directory.Data,
      recursive: true,
    });
    return res.uri;
  }

  /** Turns a stored reference into something an <img> or canvas can load. */
  src(ref: string | undefined): string | undefined {
    if (!ref) return undefined;
    return ref.startsWith('data:') ? ref : Capacitor.convertFileSrc(ref);
  }

  loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image failed to load'));
      img.src = src;
    });
  }
}
