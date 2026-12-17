import { Injectable, computed, signal } from '@angular/core';
import { Lang, Unit } from './models';

type Dict = Record<string, string>;

const en: Dict = {
  'app.name': 'Taaza',
  'common.back': 'Back',
  'common.continue': 'Continue',
  'common.save': 'Save',
  'common.cancel': 'Cancel',
  'common.add': 'Add',
  'common.done': 'Done',
  'common.yes': 'Yes',
  'common.no': 'No',

  'unit.piece': 'piece',
  'unit.kg': 'kg',
  'unit.pao': '250 g',
  'unit.dozen': 'dozen',
  'unit.litre': 'litre',
  'unit.plate': 'plate',
  'unit.pack': 'pack',

  'photos.ask': 'Show a photo with each item?',
  'photos.askHint': 'Choose No for a simple list of names.',
  'settings.title': 'Shop details',
  'settings.type': 'Shop type',
  'settings.typeLocked': 'The shop type cannot be changed after setup.',
  'home.hintList': 'Tap what is fresh today.',
  'price.ask': 'Show prices with your items?',
  'price.askHint': 'You set each price yourself and can change it any day.',
  'price.set': 'Set price',
  'price.title': 'Price',
  'price.amount': 'Price in rupees',
  'price.per': 'Per',
  'price.none': 'No price',
  'menu.prices': 'Show prices on the card',
  'menu.about': 'About',
  'about.title': 'About Taaza',
  'about.version': 'Version',
  'about.developer': 'Developer',
  'about.email': 'Email',
  'about.phone': 'Phone',
  'about.copyEmail': 'Copy email',
  'about.copyPhone': 'Copy phone number',
  'about.copied': 'Copied',

  'splash.tagline': 'Fresh updates for your customers, every day',
  'exit.title': 'Do you really want to close the app?',
  'exit.yes': 'Yes, close',
  'exit.no': 'No, stay',

  'act.title': 'Enter your activation code',
  'act.lead': 'This app opens with a code. Ask the person who gave you the app for it.',
  'act.label': 'Activation code',
  'act.button': 'Activate',
  'act.checking': 'Checking…',
  'act.net': 'Internet is needed only this one time.',
  'act.err.invalid': 'This code is not correct. Check it and try again.',
  'act.err.used': 'This code was already used on another phone. Ask for a new code.',
  'act.err.revoked': 'This code has been cancelled. Ask for a new code.',
  'act.err.expired': 'This code has expired. Ask for a new code.',
  'act.err.offline': 'Could not check the code. Turn on the internet and try again.',
  'act.err.locked': 'Too many wrong tries. Wait one minute and try again.',
  'welcome.title': "Tell your customers what's fresh, every day",
  'welcome.lead': 'Taaza makes a daily post for your WhatsApp channel in about 30 seconds. It is free.',
  'welcome.s1': 'Tap what is fresh today',
  'welcome.s2': "We make a card with your shop's name",
  'welcome.s3': 'Post it to WhatsApp, and customers come for fresh items',
  'welcome.lang': 'Choose your language',
  'welcome.start': 'Get started',
  'welcome.time': 'Setup takes about 3 minutes',

  'type.title': 'What kind of shop is it?',
  'type.lead': 'Tap one. We will suggest items for you.',

  'shop.step': 'Step 1 of 3',
  'shop.title': 'Your shop',
  'shop.lead': 'This appears on every card.',
  'shop.name': 'Shop name',
  'shop.area': 'Area and city',
  'shop.phone': 'Shop WhatsApp number',
  'shop.hours': 'Opening hours (optional)',
  'shop.opens': 'Opens at',
  'shop.closes': 'Closes at',
  'shop.notset': 'Not set',

  'items.step': 'Step 2 of 3',
  'items.title': 'What do you sell?',
  'items.lead': 'Tap the items you sell. You only do this once.',
  'items.else': 'Something else?',
  'items.placeholder': 'Type an item name',
  'items.photosTitle': 'Photos can wait',
  'items.photosBody': 'Add a photo to each item later, one at a time, whenever it is ready.',
  'items.continue': 'Continue with {n} items',

  'guide.step': 'Step 3 of 3',
  'guide.title': 'Your daily routine',
  'guide.lead': 'Three taps each morning. That is all.',
  'guide.s1t': 'Tap what is fresh',
  'guide.s1b': 'Your items are already listed. Tap the ones that are fresh today, or press Same as yesterday.',
  'guide.s2t': 'Check your card',
  'guide.s2b': "We put your shop name, today's date and your photos on one card.",
  'guide.s3t': 'Post to WhatsApp',
  'guide.s3b': 'One button opens WhatsApp. Choose your channel and press send.',
  'guide.start': 'Start using Taaza',

  'home.title': "What's fresh today?",
  'home.same': 'Same as yesterday',
  'home.setup': 'Channel and QR',
  'home.fresh': 'Fresh today',
  'home.tap': 'Tap to add',
  'home.saved': 'Saved photo',
  'home.today': "Today's photo",
  'home.nophoto': 'No photo',
  'home.hint': 'Tap what is fresh today. Use the camera only if you want a new photo.',
  'home.make': "Make today's card ({n} items)",
  'home.addItem': 'Add item',
  'home.newPhoto': 'Take a new photo',
  'home.menu': 'Menu',
  'home.addChannel': 'Add your WhatsApp channel link',

  'photo.title': 'Use this new photo?',
  'photo.new': 'New photo',
  'photo.old': 'Old photo',
  'photo.retake': 'Take it again',
  'photo.todayT': "Only for today's post",
  'photo.todayB': 'Tomorrow the old photo comes back',
  'photo.keepT': "Keep as this item's photo",
  'photo.keepB': 'Replaces the old photo for every post',
  'photo.cancel': 'Cancel, keep the old photo',
  'photo.camera': 'Take photo',
  'photo.gallery': 'Choose from gallery',

  'card.title': "Today's card",
  'card.caption': 'Caption',
  'card.cardLang': 'Card',
  'card.captionLang': 'Caption',
  'card.includeCard': 'Post the image card',
  'card.includeCaption': 'Post the caption text',
  'card.colour': 'Colour',
  'card.post': 'Post to WhatsApp channel',
  'card.status': 'Share to Status',
  'card.save': 'Save to gallery',
  'card.asked': 'Did you post it?',
  'card.posted': 'Posted',
  'card.notyet': 'Not yet',
  'card.hint': 'Choose your channel in WhatsApp, then press send.',

  'setup.title': 'Channel and QR poster',
  'setup.s1t': 'Create your WhatsApp channel',
  'setup.s1b': 'In WhatsApp open Updates, then tap + and New channel.',
  'setup.s2t': 'Paste your channel link',
  'setup.s2b': 'Open your channel, tap the link icon, copy it, and paste it here.',
  'setup.paste': 'Paste',
  'setup.linkBad': 'This does not look like a WhatsApp channel link.',
  'setup.linkOk': 'Channel link saved',
  'setup.s3t': 'Print your QR poster',
  'setup.s3b': 'Put it on the counter and the door.',
  'setup.scan': "Scan to see what's fresh today",
  'setup.download': 'Share poster to print',
  'setup.reminder': 'Daily reminder',

  'menu.language': 'Language',
  'menu.reminder': 'Daily reminder',
  'menu.shop': 'Shop details',

  'reminder.title': 'Daily reminder',
  'reminder.on': 'Remind me to post',
  'reminder.lead': 'So customers hear from you every day',
  'reminder.time': 'At what time?',
  'reminder.notifTitle': "What's fresh today?",
  'reminder.notifBody': 'Tap to pick today\'s items. Posting takes about 30 seconds.',
  'reminder.saved': 'Reminder saved',
  'reminder.denied': 'Notifications are turned off for Taaza in your phone settings.',

  'caption.fresh': 'Fresh today at {shop}',
  'caption.hours': 'Open {from} to {to}',
};

const ur: Dict = {
  'app.name': 'تازہ',
  'common.back': 'واپس',
  'common.continue': 'آگے بڑھیں',
  'common.save': 'محفوظ کریں',
  'common.cancel': 'منسوخ',
  'common.add': 'شامل کریں',
  'common.done': 'ہو گیا',
  'common.yes': 'ہاں',
  'common.no': 'نہیں',

  'unit.piece': 'عدد',
  'unit.kg': 'کلو',
  'unit.pao': 'پاؤ',
  'unit.dozen': 'درجن',
  'unit.litre': 'لیٹر',
  'unit.plate': 'پلیٹ',
  'unit.pack': 'پیکٹ',

  'photos.ask': 'کیا ہر چیز کے ساتھ تصویر دکھانی ہے؟',
  'photos.askHint': 'صرف ناموں کی سادہ فہرست کے لیے "نہیں" چنیں۔',
  'settings.title': 'دکان کی تفصیل',
  'settings.type': 'دکان کی قسم',
  'settings.typeLocked': 'سیٹ اپ کے بعد دکان کی قسم نہیں بدلی جا سکتی۔',
  'home.hintList': 'جو آج تازہ ہے اُس پر ٹیپ کریں۔',
  'price.ask': 'کیا اشیاء کے ساتھ قیمتیں بھی دکھانی ہیں؟',
  'price.askHint': 'ہر قیمت آپ خود لکھیں گے اور کسی بھی دن بدل سکتے ہیں۔',
  'price.set': 'قیمت لکھیں',
  'price.title': 'قیمت',
  'price.amount': 'قیمت روپوں میں',
  'price.per': 'فی',
  'price.none': 'قیمت نہیں',
  'menu.prices': 'کارڈ پر قیمتیں دکھائیں',
  'menu.about': 'ایپ کے بارے میں',
  'about.title': 'تازہ کے بارے میں',
  'about.version': 'ورژن',
  'about.developer': 'ڈویلپر',
  'about.email': 'ای میل',
  'about.phone': 'فون',
  'about.copyEmail': 'ای میل کاپی کریں',
  'about.copyPhone': 'فون نمبر کاپی کریں',
  'about.copied': 'کاپی ہو گیا',

  'splash.tagline': 'آپ کے گاہکوں کے لیے روز کی تازہ خبر',
  'exit.title': 'کیا آپ واقعی ایپ بند کرنا چاہتے ہیں؟',
  'exit.yes': 'ہاں، بند کریں',
  'exit.no': 'نہیں، رہنے دیں',

  'act.title': 'اپنا ایکٹیویشن کوڈ لکھیں',
  'act.lead': 'یہ ایپ کوڈ سے کھلتی ہے۔ جس نے آپ کو ایپ دی ہے اُس سے کوڈ لے لیں۔',
  'act.label': 'ایکٹیویشن کوڈ',
  'act.button': 'ایکٹیویٹ کریں',
  'act.checking': 'چیک ہو رہا ہے…',
  'act.net': 'انٹرنیٹ صرف اسی ایک بار چاہیے۔',
  'act.err.invalid': 'یہ کوڈ درست نہیں۔ دیکھ کر دوبارہ لکھیں۔',
  'act.err.used': 'یہ کوڈ کسی اور فون پر استعمال ہو چکا ہے۔ نیا کوڈ مانگیں۔',
  'act.err.revoked': 'یہ کوڈ منسوخ ہو چکا ہے۔ نیا کوڈ مانگیں۔',
  'act.err.expired': 'اس کوڈ کی مدت ختم ہو گئی ہے۔ نیا کوڈ مانگیں۔',
  'act.err.offline': 'کوڈ چیک نہیں ہو سکا۔ انٹرنیٹ آن کر کے دوبارہ کوشش کریں۔',
  'act.err.locked': 'کئی بار غلط کوڈ لکھا گیا۔ ایک منٹ بعد دوبارہ کوشش کریں۔',
  'welcome.title': 'اپنے گاہکوں کو روز بتائیں کہ آج کیا تازہ ہے',
  'welcome.lead': 'تازہ آپ کے واٹس ایپ چینل کے لیے روزانہ کی پوسٹ تقریباً 30 سیکنڈ میں بناتا ہے۔ یہ مفت ہے۔',
  'welcome.s1': 'جو آج تازہ ہے اُس پر ٹیپ کریں',
  'welcome.s2': 'ہم آپ کی دکان کے نام کا کارڈ بناتے ہیں',
  'welcome.s3': 'واٹس ایپ پر پوسٹ کریں، گاہک تازہ چیزوں کے لیے آئیں گے',
  'welcome.lang': 'اپنی زبان چنیں',
  'welcome.start': 'شروع کریں',
  'welcome.time': 'سیٹ اپ میں تقریباً 3 منٹ لگتے ہیں',

  'type.title': 'آپ کی دکان کس قسم کی ہے؟',
  'type.lead': 'ایک پر ٹیپ کریں۔ ہم آپ کے لیے اشیاء تجویز کریں گے۔',

  'shop.step': 'مرحلہ 1 از 3',
  'shop.title': 'آپ کی دکان',
  'shop.lead': 'یہ ہر کارڈ پر نظر آئے گا۔',
  'shop.name': 'دکان کا نام',
  'shop.area': 'علاقہ اور شہر',
  'shop.phone': 'دکان کا واٹس ایپ نمبر',
  'shop.hours': 'دکان کے اوقات (اختیاری)',
  'shop.opens': 'کھلنے کا وقت',
  'shop.closes': 'بند ہونے کا وقت',
  'shop.notset': 'مقرر نہیں',

  'items.step': 'مرحلہ 2 از 3',
  'items.title': 'آپ کیا بیچتے ہیں؟',
  'items.lead': 'جو چیزیں آپ بیچتے ہیں اُن پر ٹیپ کریں۔ یہ صرف ایک بار کرنا ہے۔',
  'items.else': 'کچھ اور؟',
  'items.placeholder': 'چیز کا نام لکھیں',
  'items.photosTitle': 'تصویریں بعد میں',
  'items.photosBody': 'ہر چیز کی تصویر بعد میں ایک ایک کر کے لگا سکتے ہیں۔',
  'items.continue': '{n} اشیاء کے ساتھ آگے بڑھیں',

  'guide.step': 'مرحلہ 3 از 3',
  'guide.title': 'آپ کا روزانہ کا کام',
  'guide.lead': 'ہر صبح تین ٹیپ۔ بس اتنا ہی۔',
  'guide.s1t': 'تازہ چیزوں پر ٹیپ کریں',
  'guide.s1b': 'آپ کی اشیاء پہلے سے موجود ہیں۔ جو آج تازہ ہیں اُن پر ٹیپ کریں، یا "کل جیسا ہی" دبائیں۔',
  'guide.s2t': 'اپنا کارڈ دیکھیں',
  'guide.s2b': 'ہم دکان کا نام، آج کی تاریخ اور تصویریں ایک کارڈ پر لگا دیتے ہیں۔',
  'guide.s3t': 'واٹس ایپ پر پوسٹ کریں',
  'guide.s3b': 'ایک بٹن سے واٹس ایپ کھلتا ہے۔ اپنا چینل چنیں اور بھیج دیں۔',
  'guide.start': 'تازہ استعمال کرنا شروع کریں',

  'home.title': 'آج کیا تازہ ہے؟',
  'home.same': 'کل جیسا ہی',
  'home.setup': 'چینل اور QR',
  'home.fresh': 'آج تازہ',
  'home.tap': 'شامل کریں',
  'home.saved': 'محفوظ تصویر',
  'home.today': 'آج کی تصویر',
  'home.nophoto': 'تصویر نہیں',
  'home.hint': 'جو آج تازہ ہے اُس پر ٹیپ کریں۔ نئی تصویر کے لیے کیمرہ دبائیں۔',
  'home.make': 'آج کا کارڈ بنائیں ({n} اشیاء)',
  'home.addItem': 'نئی چیز',
  'home.newPhoto': 'نئی تصویر لیں',
  'home.menu': 'مینو',
  'home.addChannel': 'اپنے واٹس ایپ چینل کا لنک ڈالیں',

  'photo.title': 'یہ نئی تصویر استعمال کریں؟',
  'photo.new': 'نئی تصویر',
  'photo.old': 'پرانی تصویر',
  'photo.retake': 'دوبارہ لیں',
  'photo.todayT': 'صرف آج کی پوسٹ کے لیے',
  'photo.todayB': 'کل پرانی تصویر واپس آ جائے گی',
  'photo.keepT': 'اس چیز کی تصویر کے طور پر رکھیں',
  'photo.keepB': 'ہر پوسٹ کے لیے پرانی تصویر کی جگہ لے گی',
  'photo.cancel': 'منسوخ کریں، پرانی تصویر رہنے دیں',
  'photo.camera': 'تصویر کھینچیں',
  'photo.gallery': 'گیلری سے چنیں',

  'card.title': 'آج کا کارڈ',
  'card.caption': 'کیپشن',
  'card.cardLang': 'کارڈ',
  'card.captionLang': 'کیپشن',
  'card.includeCard': 'تصویری کارڈ پوسٹ کریں',
  'card.includeCaption': 'کیپشن کا متن پوسٹ کریں',
  'card.colour': 'رنگ',
  'card.post': 'واٹس ایپ چینل پر پوسٹ کریں',
  'card.status': 'اسٹیٹس پر لگائیں',
  'card.save': 'گیلری میں محفوظ کریں',
  'card.asked': 'کیا آپ نے پوسٹ کر دیا؟',
  'card.posted': 'پوسٹ ہو گئی',
  'card.notyet': 'ابھی نہیں',
  'card.hint': 'واٹس ایپ میں اپنا چینل چنیں، پھر بھیج دیں۔',

  'setup.title': 'چینل اور QR پوسٹر',
  'setup.s1t': 'اپنا واٹس ایپ چینل بنائیں',
  'setup.s1b': 'واٹس ایپ میں Updates کھولیں، پھر + اور New channel دبائیں۔',
  'setup.s2t': 'چینل کا لنک پیسٹ کریں',
  'setup.s2b': 'اپنا چینل کھولیں، لنک کے نشان پر ٹیپ کریں، کاپی کریں اور یہاں پیسٹ کریں۔',
  'setup.paste': 'پیسٹ',
  'setup.linkBad': 'یہ واٹس ایپ چینل کا لنک نہیں لگتا۔',
  'setup.linkOk': 'چینل کا لنک محفوظ ہو گیا',
  'setup.s3t': 'اپنا QR پوسٹر پرنٹ کریں',
  'setup.s3b': 'اسے کاؤنٹر اور دروازے پر لگائیں۔',
  'setup.scan': 'اسکین کریں اور دیکھیں آج کیا تازہ ہے',
  'setup.download': 'پوسٹر پرنٹ کے لیے بھیجیں',
  'setup.reminder': 'روزانہ یاد دہانی',

  'menu.language': 'زبان',
  'menu.reminder': 'روزانہ یاد دہانی',
  'menu.shop': 'دکان کی تفصیل',

  'reminder.title': 'روزانہ یاد دہانی',
  'reminder.on': 'مجھے پوسٹ کرنا یاد دلائیں',
  'reminder.lead': 'تاکہ گاہک روز آپ کی خبر پائیں',
  'reminder.time': 'کس وقت؟',
  'reminder.notifTitle': 'آج کیا تازہ ہے؟',
  'reminder.notifBody': 'آج کی اشیاء چننے کے لیے ٹیپ کریں۔ پوسٹ میں تقریباً 30 سیکنڈ لگتے ہیں۔',
  'reminder.saved': 'یاد دہانی محفوظ ہو گئی',
  'reminder.denied': 'فون کی سیٹنگز میں تازہ کے نوٹیفکیشن بند ہیں۔',

  'caption.fresh': 'آج {shop} پر تازہ',
  'caption.hours': 'اوقات: {from} سے {to}',
};

const DICTS: Record<Lang, Dict> = { en, ur };

export const LANGS: { id: Lang; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'ur', label: 'اردو' },
];

@Injectable({ providedIn: 'root' })
export class I18n {
  readonly lang = signal<Lang>('en');
  readonly dir = computed(() => (this.lang() === 'ur' ? 'rtl' : 'ltr'));

  setLang(lang: Lang): void {
    this.lang.set(lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = this.dir();
  }

  /** Translate in the app language. Reads the lang signal, so templates update on change. */
  t = (key: string, params?: Record<string, string | number>): string => this.tIn(this.lang(), key, params);

  /** Translate in a specific language (card and caption use their own). */
  tIn(lang: Lang, key: string, params?: Record<string, string | number>): string {
    let s = DICTS[lang][key] ?? en[key] ?? key;
    if (params) for (const k of Object.keys(params)) s = s.replace(`{${k}}`, String(params[k]));
    return s;
  }

  /** "Rs 120 / kg" in English, "120 روپے فی کلو" in Urdu. */
  priceText(lang: Lang, price: number, unit: Unit): string {
    const p = this.priceParts(lang, price, unit);
    return `${p.amount} ${p.per}`;
  }

  /** The price in two parts, so a card can set the amount in bold and the unit lighter. */
  priceParts(lang: Lang, price: number, unit: Unit): { amount: string; per: string } {
    const n = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(price);
    const u = this.tIn(lang, 'unit.' + unit);
    return lang === 'ur' ? { amount: `${n} روپے`, per: `فی ${u}` } : { amount: `Rs ${n}`, per: `/ ${u}` };
  }

  /** "8 am" in English, "صبح 8 بجے" in Urdu, for an hour from 0 to 23. */
  hourLabel(lang: Lang, hour: number): string {
    const h12 = hour % 12 === 0 ? 12 : hour % 12;
    if (lang === 'ur') {
      const part = hour < 4 ? 'رات' : hour < 12 ? 'صبح' : hour < 16 ? 'دوپہر' : hour < 19 ? 'شام' : 'رات';
      return `${part} ${h12} بجے`;
    }
    return `${h12} ${hour < 12 ? 'am' : 'pm'}`;
  }

  /** "Thursday 17 December" with Western digits in both languages. */
  dateText(lang: Lang, d = new Date()): string {
    const locale = lang === 'ur' ? 'ur-PK-u-nu-latn' : 'en-GB';
    return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  }
}
