import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/** Hands a rendered card to Android's share sheet, where the owner picks their WhatsApp channel. */
@Injectable({ providedIn: 'root' })
export class Sharer {
  /** Returns true when the share sheet opened. It cannot tell whether the post was sent. */
  async image(canvas: HTMLCanvasElement, text: string, fileName = 'taaza-card.png'): Promise<boolean> {
    const dataUrl = canvas.toDataURL('image/png');
    if (Capacitor.isNativePlatform()) {
      const file = await Filesystem.writeFile({ path: fileName, data: dataUrl.split(',')[1], directory: Directory.Cache });
      try {
        await Share.share({ text, files: [file.uri], dialogTitle: 'WhatsApp' });
        return true;
      } catch {
        return false; // owner closed the sheet
      }
    }
    const blob = await (await fetch(dataUrl)).blob();
    const file = new File([blob], fileName, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text });
        return true;
      } catch {
        return false;
      }
    }
    this.download(dataUrl, fileName);
    return true;
  }

  /** Shares text alone, for owners who post without the image. */
  async text(text: string): Promise<boolean> {
    try {
      if (Capacitor.isNativePlatform()) {
        await Share.share({ text, dialogTitle: 'WhatsApp' });
        return true;
      }
      if (navigator.share) {
        await navigator.share({ text });
        return true;
      }
      await this.copy(text);
      return true;
    } catch {
      return false;
    }
  }

  /** Saves the card where the owner can find it (Documents/Taaza on the phone). */
  async save(canvas: HTMLCanvasElement, fileName: string): Promise<boolean> {
    const dataUrl = canvas.toDataURL('image/png');
    if (!Capacitor.isNativePlatform()) {
      this.download(dataUrl, fileName);
      return true;
    }
    try {
      await Filesystem.writeFile({ path: `Taaza/${fileName}`, data: dataUrl.split(',')[1], directory: Directory.Documents, recursive: true });
      return true;
    } catch {
      return false;
    }
  }

  async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* clipboard not available */
    }
  }

  private download(dataUrl: string, fileName: string): void {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = fileName;
    a.click();
  }
}
