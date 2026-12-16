import { Lang } from './models';

export interface BusinessType {
  id: string;
  name: Record<Lang, string>;
  /** Default card headline. */
  headline: Record<Lang, string>;
  /** SVG path for the 24x24 stroke icon. */
  icon: string;
  items: Record<Lang, string>[];
}

const it = (en: string, ur: string): Record<Lang, string> => ({ en, ur });

export const BUSINESS_TYPES: BusinessType[] = [
  {
    id: 'bakery',
    name: it('Bakery', 'بیکری'),
    headline: it('Fresh today', 'آج تازہ'),
    icon: 'M4 11c0-3 3-5 8-5s8 2 8 5c0 1-1 2-2 2v5H6v-5c-1 0-2-1-2-2z',
    items: [
      it('Fruit cake', 'فروٹ کیک'), it('Plain cake', 'سادہ کیک'), it('Pastries', 'پیسٹری'),
      it('Chicken patties', 'چکن پیٹیز'), it('Zeera biscuits', 'زیرہ بسکٹ'), it('Naan khatai', 'نان خطائی'),
      it('Rusk', 'رس'), it('Bread', 'ڈبل روٹی'), it('Buns', 'بن'), it('Cream rolls', 'کریم رول'),
      it('Pizza', 'پیزا'), it('Samosas', 'سموسے'),
    ],
  },
  {
    id: 'sweets',
    name: it('Sweets', 'مٹھائی'),
    headline: it('Fresh today', 'آج تازہ'),
    icon: 'M12 5a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM9.5 11h.01M14.5 11h.01M12 14.5h.01',
    items: [
      it('Gulab jamun', 'گلاب جامن'), it('Barfi', 'برفی'), it('Jalebi', 'جلیبی'), it('Rasmalai', 'رس ملائی'),
      it('Laddu', 'لڈو'), it('Kalakand', 'قلاقند'), it('Halwa', 'حلوہ'), it('Nimko', 'نمکو'),
    ],
  },
  {
    id: 'restaurant',
    name: it('Restaurant', 'ریسٹورنٹ'),
    headline: it("Today's menu", 'آج کا مینو'),
    icon: 'M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16zM12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8z',
    items: [
      it('Daal', 'دال'), it('Chicken karahi', 'چکن کڑاہی'), it('Biryani', 'بریانی'), it('Nihari', 'نہاری'),
      it('Haleem', 'حلیم'), it('Qorma', 'قورمہ'), it('Sabzi', 'سبزی'), it('Roti', 'روٹی'),
    ],
  },
  {
    id: 'fastfood',
    name: it('Fast food', 'فاسٹ فوڈ'),
    headline: it('Hot and ready', 'گرما گرم تیار'),
    icon: 'M4 11a8 5 0 0 1 16 0zM4 14h16M5 17h14v1a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z',
    items: [
      it('Zinger burger', 'زنگر برگر'), it('Shawarma', 'شوارما'), it('Fries', 'فرائز'), it('Chicken roll', 'چکن رول'),
      it('Pizza', 'پیزا'), it('Broast', 'بروسٹ'),
    ],
  },
  {
    id: 'tandoor',
    name: it('Tandoor and naan', 'تندور اور نان'),
    headline: it('Hot from the tandoor', 'تندور سے گرما گرم'),
    icon: 'M5 8c2-3 12-3 14 0l-3 11c-2 2-6 2-8 0zM10 11h.01M14 11h.01M12 15h.01',
    items: [
      it('Naan', 'نان'), it('Roghni naan', 'روغنی نان'), it('Kulcha', 'کلچہ'), it('Roti', 'روٹی'),
      it('Qeema naan', 'قیمہ نان'), it('Paratha', 'پراٹھا'),
    ],
  },
  {
    id: 'dairy',
    name: it('Dairy', 'ڈیری'),
    headline: it('Fresh today', 'آج تازہ'),
    icon: 'M10 3h4v3l2 3v11H8V9l2-3zM8 13h8',
    items: [
      it('Milk', 'دودھ'), it('Yoghurt', 'دہی'), it('Lassi', 'لسی'), it('Butter', 'مکھن'),
      it('Desi ghee', 'دیسی گھی'), it('Kheer', 'کھیر'),
    ],
  },
  {
    id: 'meat',
    name: it('Meat and chicken', 'گوشت اور چکن'),
    headline: it('Fresh today', 'آج تازہ'),
    icon: 'M14 4a5 5 0 0 1 5 5c0 4-4 6-8 6l-4 4a2 2 0 1 1-2-2l4-4c0-4 1-9 5-9z',
    items: [
      it('Chicken', 'چکن'), it('Mutton', 'مٹن'), it('Beef', 'بیف'), it('Qeema', 'قیمہ'),
      it('Boneless chicken', 'بون لیس چکن'),
    ],
  },
  {
    id: 'fish',
    name: it('Fish', 'مچھلی'),
    headline: it('Fresh catch', 'تازہ مچھلی'),
    icon: 'M3 12c4-5 10-5 14 0c-4 5-10 5-14 0zM17 12l4-3v6zM7 11.5h.01',
    items: [it('Rahu', 'رہو'), it('Pomfret', 'پاپلیٹ'), it('Prawns', 'جھینگے'), it('Fried fish', 'فرائی مچھلی')],
  },
  {
    id: 'produce',
    name: it('Fruit and vegetables', 'پھل اور سبزی'),
    headline: it('Arrived today', 'آج آیا ہے'),
    icon: 'M12 8c-4-2-7 1-7 5s3 7 7 6c4 1 7-2 7-6s-3-7-7-5zM12 8V4',
    items: [
      it('Seasonal fruit', 'موسمی پھل'), it('Tomatoes', 'ٹماٹر'), it('Potatoes', 'آلو'), it('Onions', 'پیاز'),
      it('Green vegetables', 'ہری سبزیاں'), it('Bananas', 'کیلے'), it('Apples', 'سیب'),
    ],
  },
  {
    id: 'juice',
    name: it('Juice corner', 'جوس کارنر'),
    headline: it('Fresh today', 'آج تازہ'),
    icon: 'M7 6h10l-1.5 14h-7zM8 11h8M14 6l2-3',
    items: [
      it('Orange juice', 'مالٹے کا جوس'), it('Mango shake', 'مینگو شیک'), it('Sugarcane juice', 'گنے کا رس'),
      it('Banana shake', 'کیلے کا شیک'), it('Falsa juice', 'فالسے کا جوس'),
    ],
  },
  {
    id: 'homekitchen',
    name: it('Home kitchen', 'گھریلو کچن'),
    headline: it("Today's menu", 'آج کا مینو'),
    icon: 'M5 10h14v6a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM3 10h18M9 7h6',
    items: [
      it('Daal chawal', 'دال چاول'), it('Chicken salan', 'چکن سالن'), it('Biryani', 'بریانی'),
      it('Sabzi', 'سبزی'), it('Roti', 'روٹی'), it('Kheer', 'کھیر'),
    ],
  },
  {
    id: 'other',
    name: it('Other', 'دیگر'),
    headline: it('Fresh today', 'آج تازہ'),
    icon: 'M12 5v14M5 12h14',
    items: [],
  },
];

export function businessType(id: string): BusinessType {
  return BUSINESS_TYPES.find((b) => b.id === id) ?? BUSINESS_TYPES[BUSINESS_TYPES.length - 1];
}
