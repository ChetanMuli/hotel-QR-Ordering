import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { pool, q, one } from './db.js';
import { migrate } from './migrate.js';
import { newToken } from './utils.js';

async function seedHotelData({ name, slug, gstin, address, brandColor = '#EA580C', planName = 'Pro', hasBar = true, upiId, ownerName, ownerEmail, pin = '1234', tables, menu }) {
  const existing = await one('SELECT id, has_bar FROM hotels WHERE slug=?', [slug]);
  const prefix = slug === 'demo-hotel' ? 'demo.local' : `${slug}.local`;
  const pw = await bcrypt.hash('Demo@12345', 10);
  const barPin = String(pin).replace(/./g, c => String((+c + 4) % 10));
  if (existing) {
    if ((hasBar || existing.has_bar) && !(await one("SELECT id FROM users WHERE hotel_id=? AND role='BAR'", [existing.id]))) {
      await q('INSERT INTO users (hotel_id,name,email,password_hash,pin_hash,role) VALUES (?,?,?,?,?,?)',
        [existing.id, `Bar Tender (${name.split(' ')[0]})`, `bar@${prefix}`, pw, await bcrypt.hash(barPin, 10), 'BAR']);
    }
    return null;
  }
  const plan = await one('SELECT id FROM plans WHERE name=?', [planName]);
  const [h] = await pool.query(
    'INSERT INTO hotels (name,slug,gstin,address,brand_color,tax_percent,webhook_key,gateway_provider,has_bar,upi_id,upi_name,bank_account_name,bank_name,bank_account_number,bank_ifsc) VALUES (?,?,?,?,?,5,?,?,?,?,?,?,?,?,?)',
    [name, slug, gstin, address, brandColor, newToken(16), config.isProd ? null : 'MOCK', hasBar ? 1 : 0, upiId || null, name, name, 'HDFC Bank', '50200019283746', 'HDFC0001234']
  );
  const hid = h.insertId;
  await q('INSERT INTO subscriptions (hotel_id,plan_id,start_date,end_date) VALUES (?,?,CURDATE(),DATE_ADD(CURDATE(), INTERVAL 1 YEAR))', [hid, plan.id]);
  const pinH = await bcrypt.hash(pin, 10);
  const barPinH = await bcrypt.hash(barPin, 10);
  await q('INSERT INTO users (hotel_id,name,email,password_hash,pin_hash,role) VALUES (?,?,?,?,?,?)', [hid, ownerName, ownerEmail, pw, null, 'OWNER']);
  const staffRoles = [['Manager', 'MANAGER'], ['Cashier', 'CASHIER'], ['Kitchen', 'KITCHEN'], ...(hasBar ? [['Bar Tender', 'BAR']] : []), ['Waiter', 'WAITER']];
  for (const [uname, role] of staffRoles) {
    await q('INSERT INTO users (hotel_id,name,email,password_hash,pin_hash,role) VALUES (?,?,?,?,?,?)',
      [hid, `${uname} (${name.split(' ')[0]})`, `${role.toLowerCase()}@${prefix}`, pw, role === 'BAR' ? barPinH : pinH, role]);
  }
  for (const t of tables) {
    const [num, area, floor = 'Ground Floor'] = t;
    await q('INSERT INTO dining_tables (hotel_id,number,floor,area,qr_token) VALUES (?,?,?,?,?)', [hid, String(num), floor, area, newToken()]);
  }
  let so = 0;
  for (const [cn, mr, hi, station, items] of menu) {
    const [c] = await pool.query('INSERT INTO categories (hotel_id,name,name_mr,name_hi,station,sort_order) VALUES (?,?,?,?,?,?)', [hid, cn, mr, hi, station, so++]);
    for (const it of items) {
      const [n, nmr, nhi, price, veg, opts = [], meta = {}] = it;
      const img = meta.img || (station === 'BAR' ? '/dishes/default-bar.svg' : '/dishes/default-food.svg');
      const [m] = await pool.query(
        'INSERT INTO menu_items (hotel_id,category_id,name,name_mr,name_hi,price,is_veg,is_bestseller,spice_level,image_url) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [hid, c.insertId, n, nmr, nhi, price, veg, meta.best ? 1 : 0, meta.spice || null, img]
      );
      for (const [otype, oname, odelta] of opts) {
        await q('INSERT INTO item_options (hotel_id,item_id,type,name,price_delta) VALUES (?,?,?,?,?)', [hid, m.insertId, otype, oname, odelta]);
      }
    }
  }
  return hid;
}

export async function seed({ demo = true } = {}) {
  await migrate();
  const plans = [['Basic', 10, 5, 0, 0, 1, 999], ['Pro', 40, 20, 1, 1, 1, 1999], ['Premium', 200, 100, 1, 1, 1, 3999]];
  for (const p of plans) await q('INSERT IGNORE INTO plans (name,max_tables,max_staff,online_payments,multi_language,reports,price_monthly) VALUES (?,?,?,?,?,?,?)', p);
  if (!(await one('SELECT id FROM users WHERE role="SUPER_ADMIN"')))
    await q('INSERT INTO users (hotel_id,name,email,password_hash,role) VALUES (NULL,?,?,?,?)', ['Super Admin', config.superAdmin.email, await bcrypt.hash(config.superAdmin.password, 10), 'SUPER_ADMIN']);
  if (!demo) return;

  const halfFull = (halfDelta, addon = true) => [
    ['VARIANT', 'Half', halfDelta],
    ['VARIANT', 'Full', 0],
    ...(addon ? [['ADDON', 'Extra cheese', 30]] : []),
  ];
  const pegMl = (p30, p60, p90, p180, addons = []) => [
    ['VARIANT', '30 ml', +(p30 - p60).toFixed(2)],
    ['VARIANT', '60 ml', 0],
    ['VARIANT', '90 ml', +(p90 - p60).toFixed(2)],
    ['VARIANT', '180 ml', +(p180 - p60).toFixed(2)],
    ...addons,
  ];

  // 1. Demo Hotel (keeps category order & item structure compatible with automated tests)
  await seedHotelData({
    name: 'Demo Hotel & Restaurant',
    slug: 'demo-hotel',
    gstin: '27ABCDE1234F1Z5',
    address: 'Ahilyanagar, Maharashtra',
    brandColor: '#EA580C',
    planName: 'Pro',
    hasBar: true,
    upiId: 'demohotel@okaxis',
    ownerName: 'Owner Demo',
    ownerEmail: 'owner@demo.local',
    pin: '1234',
    tables: [['1', 'Main Hall', 'Ground Floor'], ['2', 'Main Hall', 'Ground Floor'], ['3', 'Main Hall', 'Ground Floor'], ['4', 'AC Hall', '1st Floor'], ['5', 'AC Hall', '1st Floor'], ['6', 'Garden', 'Ground Floor'], ['7', 'Garden', 'Ground Floor'], ['8', 'Bar Lounge', '2nd Floor']],
    menu: [
      ['Starters', 'स्टार्टर्स', 'स्टार्टर्स', 'KITCHEN', [
        ['Paneer Tikka', 'पनीर टिक्का', 'पनीर टिक्का', 220, 1, halfFull(-60), { best: true, spice: 'Medium', img: '/dishes/paneer-tikka.svg' }],
        ['Chicken 65', 'चिकन ६५', 'चिकन 65', 260, 0, halfFull(-80, false), { spice: 'Spicy', img: '/dishes/chicken-65.svg' }],
        ['Veg Manchurian', 'व्हेज मंचुरियन', 'वेज मंचूरियन', 180, 1, halfFull(-50, false), { spice: 'Medium', img: '/dishes/veg-manchurian.svg' }],
      ]],
      ['Main Course', 'मुख्य जेवण', 'मुख्य भोजन', 'KITCHEN', [
        ['Dal Tadka', 'दाल तडका', 'दाल तड़का', 160, 1, halfFull(-50, false), { spice: 'Mild', img: '/dishes/dal-tadka.svg' }],
        ['Butter Chicken', 'बटर चिकन', 'बटर चिकन', 320, 0, halfFull(-60), { best: true, spice: 'Mild', img: '/dishes/butter-chicken.svg' }],
        ['Paneer Butter Masala', 'पनीर बटर मसाला', 'पनीर बटर मसाला', 260, 1, halfFull(-70, false), { best: true, spice: 'Mild', img: '/dishes/paneer-butter.svg' }],
        ['Butter Naan', 'बटर नान', 'बटर नान', 45, 1, [], { img: '/dishes/butter-naan.svg' }],
        ['Jeera Rice', 'जिरा राईस', 'जीरा राइस', 120, 1, halfFull(-40, false), { img: '/dishes/jeera-rice.svg' }],
      ]],
      ['Juice & Cold-Drinks', 'ज्यूस आणि कोल्ड्रिंक्स', 'जूस और कोल्ड ड्रिंक्स', 'BAR', [
        ['Fresh Lime Soda', 'लिंबू सोडा', 'नींबू सोडा', 70, 1, [], { img: '/dishes/lime-soda.svg' }],
        ['Masala Chaas', 'मसाला ताक', 'मसाला छाछ', 50, 1, [], { img: '/dishes/chaas.svg' }],
        ['Cold Coffee', 'कोल्ड कॉफी', 'कोल्ड कॉफी', 110, 1, [['ADDON', 'Vanilla Ice Cream', 30]], { best: true, img: '/dishes/cold-coffee.svg' }],
      ]],
      ['Bar & Alcoholic Drinks', 'बार आणि पेये', 'बार और अल्कोहल पेय', 'BAR', [
        ['Classic Mojito (Mocktail)', 'मोजिटो', 'मोजिटो', 160, 1, [], { img: '/dishes/mojito.svg' }],
        ['Kingfisher Ultra Beer', 'किंगफिशर बिअर', 'किंगफिशर बीयर', 280, 1, [['VARIANT', 'Pint (330ml)', -80], ['VARIANT', 'Bottle (650ml)', 0], ['VARIANT', 'Tower (1.5L)', 480]], { best: true, img: '/dishes/beer.svg' }],
        ['Single Malt Whisky', 'व्हिस्की', 'व्हिस्की', 380, 1, pegMl(230, 380, 540, 1020, [['ADDON', 'Tonic / Ginger Ale', 50]]), { img: '/dishes/whisky.svg' }],
        ['Old Monk Rum & Cola', 'ओल्ड मंक रम', 'ओल्ड मंक रम', 240, 1, pegMl(150, 240, 340, 640), { img: '/dishes/rum.svg' }],
        ['Absolute Vodka Martini', 'व्होडका मार्टिनी', 'वोदका मार्टिनी', 350, 1, pegMl(210, 350, 490, 940), { img: '/dishes/vodka.svg' }],
        ['House Red Wine', 'रेड वाईन', 'रेड वाइन', 340, 1, [['VARIANT', 'Glass (150ml)', 0], ['VARIANT', 'Bottle (750ml)', 1200]], { img: '/dishes/wine.svg' }],
      ]],
    ],
  });

  // 2. Hotel Sahyadri & Bar
  await seedHotelData({
    name: 'Hotel Sahyadri & Bar',
    slug: 'sahyadri-bar',
    gstin: '27SAHYA4412K1Z8',
    address: 'FC Road, Pune, Maharashtra',
    brandColor: '#D97706',
    planName: 'Pro',
    hasBar: true,
    upiId: 'sahyadribar@okicici',
    ownerName: 'Rajesh Deshmukh',
    ownerEmail: 'owner@sahyadri.local',
    pin: '2222',
    tables: [['AC-1', 'AC Hall', '1st Floor'], ['AC-2', 'AC Hall', '1st Floor'], ['G-1', 'Garden', 'Ground Floor'], ['G-2', 'Garden', 'Ground Floor'], ['G-3', 'Garden', 'Ground Floor'], ['B-1', 'Bar Lounge', '2nd Floor'], ['B-2', 'Bar Lounge', '2nd Floor'], ['R-1', 'Rooftop', 'Rooftop']],
    menu: [
      ['Maharashtrian Starters', 'मराठमोळे स्टार्टर्स', 'महाराष्ट्रीयन स्टार्टर्स', 'KITCHEN', [
        ['Kothimbir Vadi', 'कोथिंबीर वडी', 'कोथिंबीर वड़ी', 140, 1, [], { img: '/dishes/veg-manchurian.svg' }],
        ['Chicken Sukka', 'चिकन सुक्का', 'चिकन सुक्का', 290, 0, halfFull(-90, false), { best: true, spice: 'Spicy', img: '/dishes/chicken-65.svg' }],
        ['Koliwada Prawns', 'कोळीवाडा प्रॉन्स', 'कोलीवाड़ा प्रॉन्स', 360, 0, [], { img: '/dishes/prawns.svg' }],
      ]],
      ['Special Thali & Biryani', 'स्पेशल थाळी आणि बिर्याणी', 'स्पेशल थाली और बिरयानी', 'KITCHEN', [
        ['Mutton Bhakri Thali', 'मटण भाकरी थाळी', 'मटन भाकरी थाली', 420, 0, [], { best: true, img: '/dishes/thali.svg' }],
        ['Veg Kolhapuri', 'व्हेज कोल्हापुरी', 'वेज कोल्हापुरी', 240, 1, halfFull(-70, false), { spice: 'Spicy', img: '/dishes/paneer-butter.svg' }],
        ['Hyderabadi Dum Biryani', 'दम बिर्याणी', 'दम बिरयानी', 300, 0, halfFull(-90, false), { best: true, img: '/dishes/biryani.svg' }],
      ]],
      ['Bar & Beverages', 'बार आणि पेये', 'बार और पेय', 'BAR', [
        ['Sol Kadhi', 'सोलकढी', 'सोलकढ़ी', 80, 1, [], { img: '/dishes/chaas.svg' }],
        ['Kingfisher Premium', 'किंगफिशर बिअर', 'किंगफिशर बीयर', 240, 1, [['VARIANT', 'Pint (330ml)', -70], ['VARIANT', 'Bottle (650ml)', 0]], { best: true, img: '/dishes/beer.svg' }],
        ['Blended Reserve Whisky', 'व्हिस्की', 'व्हिस्की', 340, 1, pegMl(210, 340, 480, 920), { img: '/dishes/whisky.svg' }],
        ['Dark Spiced Rum', 'रम', 'रम', 240, 1, pegMl(150, 240, 340, 640), { img: '/dishes/rum.svg' }],
        ['Blue Lagoon Mocktail', 'ब्लू लगून', 'ब्लू लगून', 170, 1, [], { img: '/dishes/mojito.svg' }],
        ['Masala Peanut Chakna', 'मसाला शेंगदाणा', 'मसाला मूंगफली', 110, 1, [], { img: '/dishes/default-bar.svg' }],
      ]],
    ],
  });

  // 3. Royal Spice Family Kitchen (No Bar)
  await seedHotelData({
    name: 'Royal Spice Family Kitchen',
    slug: 'royal-spice',
    gstin: '27ROYAL8821M1Z2',
    address: 'College Road, Nashik',
    brandColor: '#059669',
    planName: 'Basic',
    hasBar: false,
    upiId: 'royalspice@okhdfcbank',
    ownerName: 'Ananya Joshi',
    ownerEmail: 'owner@royalspice.local',
    pin: '3333',
    tables: [['1', 'AC Family', '1st Floor'], ['2', 'AC Family', '1st Floor'], ['3', 'AC Family', '1st Floor'], ['4', 'Non-AC', 'Ground Floor'], ['5', 'Non-AC', 'Ground Floor'], ['6', 'Garden', 'Ground Floor']],
    menu: [
      ['Veg Starters', 'व्हेज स्टार्टर्स', 'वेज स्टार्टर्स', 'KITCHEN', [
        ['Hara Bhara Kabab', 'हरा भरा कबाब', 'हरा भरा कबाब', 190, 1, halfFull(-60, false), { best: true, img: '/dishes/paneer-tikka.svg' }],
        ['Crispy Corn', 'क्रिस्पी कॉर्न', 'क्रिस्पी कॉर्न', 170, 1, [], { img: '/dishes/veg-manchurian.svg' }],
      ]],
      ['Main Course', 'मुख्य जेवण', 'मुख्य भोजन', 'KITCHEN', [
        ['Paneer Kadhai', 'पनीर कढई', 'पनीर कड़ाही', 270, 1, halfFull(-80, false), { best: true, img: '/dishes/paneer-butter.svg' }],
        ['Dal Makhani', 'दाल मखनी', 'दाल मखनी', 210, 1, halfFull(-60, false), { img: '/dishes/dal-tadka.svg' }],
        ['Garlic Naan', 'गार्लिक नान', 'गार्लिक नान', 55, 1, [], { img: '/dishes/butter-naan.svg' }],
      ]],
      ['Coolers & Desserts', 'शीतपेये आणि मिठाई', 'शीतल पेय और मिठाई', 'KITCHEN', [
        ['Sweet Lassi', 'गोड लस्सी', 'मीठी लस्सी', 80, 1, [], { img: '/dishes/chaas.svg' }],
        ['Gulab Jamun (2 pcs)', 'गुलाब जामून', 'गुलाब जामुन', 90, 1, [], { img: '/dishes/dessert.svg' }],
      ]],
    ],
  });

  // 4. Coastal Bay Lounge & Bar
  await seedHotelData({
    name: 'Coastal Bay Lounge & Bar',
    slug: 'coastal-bay',
    gstin: '27COAST9910P1Z9',
    address: 'Juhu Tara Road, Mumbai',
    brandColor: '#2563EB',
    planName: 'Premium',
    hasBar: true,
    upiId: 'coastalbay@oksbi',
    ownerName: 'Vikram Naik',
    ownerEmail: 'owner@coastalbay.local',
    pin: '4444',
    tables: [['S1', 'Sea Deck', 'Ground Floor'], ['S2', 'Sea Deck', 'Ground Floor'], ['A1', 'AC Lounge', '1st Floor'], ['A2', 'AC Lounge', '1st Floor'], ['B1', 'Bar Counter', '2nd Floor'], ['B2', 'Bar Counter', '2nd Floor']],
    menu: [
      ['Coastal Starters', 'कोस्टल स्टार्टर्स', 'कोस्टल स्टार्टर्स', 'KITCHEN', [
        ['Surmai Rava Fry', 'सुरमई रवा फ्राय', 'सुरमई रवा फ्राई', 450, 0, [], { best: true, spice: 'Medium', img: '/dishes/fish.svg' }],
        ['Tandoori Mushroom', 'तंदुरी मशरूम', 'तंदूरी मशरूम', 260, 1, halfFull(-70, false), { img: '/dishes/paneer-tikka.svg' }],
      ]],
      ['Coastal Mains', 'मुख्य जेवण', 'मुख्य भोजन', 'KITCHEN', [
        ['Malvani Fish Curry', 'मालवणी फिश करी', 'मालवणी फिश करी', 420, 0, [], { spice: 'Spicy', img: '/dishes/fish.svg' }],
        ['Neer Dosa (3 pcs)', 'नीर डोसा', 'नीर डोसा', 110, 1, [], { img: '/dishes/butter-naan.svg' }],
      ]],
      ['Signature Bar', 'सिग्नेचर बार', 'सिग्नेचर बार', 'BAR', [
        ['Kokum Gin Fizz', 'कोकम जिन फिझ', 'कोकम जिन फ़िज़', 420, 1, pegMl(250, 420, 590, 1120), { best: true, img: '/dishes/vodka.svg' }],
        ['Chilled Corona', 'कोरोना बिअर', 'कोरोना बीयर', 350, 1, [], { img: '/dishes/beer.svg' }],
        ['Tender Coconut Cooler', 'नारळ कूलर', 'नारियल कूलर', 140, 1, [], { img: '/dishes/lime-soda.svg' }],
      ]],
    ],
  });
}

if (process.argv[1].endsWith('seed.js')) {
  await seed();
  const hotels = await q('SELECT id,name,slug,has_bar FROM hotels ORDER BY id');
  console.log('\nSeed complete.');
  console.log('  Super admin : ' + config.superAdmin.email + ' / ' + config.superAdmin.password);
  for (const h of hotels) {
    const owner = await one("SELECT email FROM users WHERE hotel_id=? AND role='OWNER'", [h.id]);
    const t = await one('SELECT number,qr_token FROM dining_tables WHERE hotel_id=? ORDER BY id LIMIT 1', [h.id]);
    console.log(`  Hotel: ${h.name} (${h.slug}, bar=${h.has_bar ? 'yes' : 'no'}) | Owner: ${owner?.email} / Demo@12345`);
    if (t) console.log(`    Sample QR (Table ${t.number}): ${config.appUrl}/t/${h.slug}/${t.qr_token}`);
  }
  process.exit(0);
}
