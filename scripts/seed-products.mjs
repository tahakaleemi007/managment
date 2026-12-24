import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadEnvLocal() {
  const envPath = resolve(process.cwd(), '.env.local');
  if (!existsSync(envPath)) return;
  const lines = readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const rawVal = trimmed.slice(eq + 1).trim();
    const val = rawVal.replace(/^["']|["']$/g, '');
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const supabaseUrl =
  process.env.VITE_SUPABASE_URL?.trim() || 'https://rzynbrvnvphcsctqzila.supabase.co';
const supabaseKey =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
  'sb_publishable_sznL6IPVt0uZx52ymSgBng_1nEQTr0n';

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function makeEan13(index) {
  const body = `8901058${String(index).padStart(5, '0')}`;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const digit = Number(body[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const check = (10 - (sum % 10)) % 10;
  return `${body}${check}`;
}

// Tuple format: [name, category, brand, variant, sku, hsn, price, gst, inclGst, cost, stock, unit, lowThreshold, desc]
const RAW_PRODUCTS = [
  // Grocery (30 items)
  ['India Gate Basmati Rice 5kg', 'Grocery', 'India Gate', '5 kg', 'GRC-RICE-001', '1006', 540, 5, true, 465, 28, 'pcs', 5, 'Aged long-grain basmati rice pack'],
  ['Aashirvaad Whole Wheat Atta 10kg', 'Grocery', 'Aashirvaad', '10 kg', 'GRC-ATTA-002', '1101', 465, 0, true, 405, 34, 'pcs', 6, 'Stone-ground chakki fresh wheat flour'],
  ['Fortune Sunlite Refined Oil 1L', 'Grocery', 'Fortune', '1 L', 'GRC-OIL-003', '1512', 148, 5, true, 128, 45, 'litre', 8, 'Refined sunflower cooking oil pouch'],
  ['Tata Salt Iodized 1kg', 'Grocery', 'Tata', '1 kg', 'GRC-SALT-004', '2501', 28, 0, true, 22, 95, 'kg', 10, 'Vacuum evaporated iodized table salt'],
  ['Tata Tea Gold 500g', 'Grocery', 'Tata Tea', '500 g', 'GRC-TEA-005', '0902', 295, 5, true, 245, 22, 'pcs', 5, 'Assam CTC blend with long tea leaves'],
  ['Bru Instant Coffee 200g', 'Grocery', 'Bru', '200 g', 'GRC-COFF-006', '2101', 360, 18, true, 295, 16, 'pcs', 5, 'Roasted arabica and robusta coffee jar'],
  ['Amul Pure Ghee 1L Tin', 'Grocery', 'Amul', '1 L', 'GRC-GHEE-007', '0405', 635, 12, true, 560, 19, 'litre', 5, 'Clarified cow milk butterfat'],
  ['Amul Butter Pasteurized 500g', 'Grocery', 'Amul', '500 g', 'GRC-BUTR-008', '0405', 285, 12, true, 248, 14, 'pcs', 5, 'Salted pasteurized table butter'],
  ['Saffola Gold Cooking Oil 5L', 'Grocery', 'Saffola', '5 L', 'GRC-OIL-009', '1515', 895, 5, true, 780, 12, 'litre', 4, 'Blended rice bran and corn oil jar'],
  ['Daawat Rozana Basmati 1kg', 'Grocery', 'Daawat', '1 kg', 'GRC-RICE-010', '1006', 112, 5, true, 92, 42, 'kg', 8, 'Everyday basmati rice'],
  ['Tata Sampann Toor Dal 1kg', 'Grocery', 'Tata Sampann', '1 kg', 'GRC-DAL-011', '0713', 189, 0, true, 158, 36, 'kg', 6, 'Unpolished pigeon pea lentils'],
  ['Tata Sampann Moong Dal 1kg', 'Grocery', 'Tata Sampann', '1 kg', 'GRC-DAL-012', '0713', 165, 0, true, 138, 29, 'kg', 6, 'Split yellow moong lentils'],
  ['MTR Sambar Powder 200g', 'Grocery', 'MTR', '200 g', 'GRC-SPIC-013', '0910', 115, 5, true, 91, 24, 'pcs', 5, 'Traditional South Indian spice mix'],
  ['Everest Kashmiri Lal Mirch 100g', 'Grocery', 'Everest', '100 g', 'GRC-SPIC-014', '0904', 96, 5, true, 76, 31, 'pcs', 5, 'Mild red chili powder for color and aroma'],
  ['MDH Garam Masala 100g', 'Grocery', 'MDH', '100 g', 'GRC-SPIC-015', '0910', 92, 5, true, 72, 27, 'pcs', 5, 'Whole roasted Indian garam masala'],
  ['Maggi 2-Minute Noodles 560g', 'Grocery', 'Nestle', '8 Pack', 'GRC-NOOD-016', '1902', 112, 18, true, 93, 52, 'pcs', 10, 'Masala instant noodles family pack'],
  ['Parle-G Gold Biscuits 1kg', 'Grocery', 'Parle', '1 kg', 'GRC-BISC-017', '1905', 140, 18, true, 114, 38, 'pcs', 8, 'Classic wheat glucose biscuits'],
  ['Britannia Good Day Cashew 600g', 'Grocery', 'Britannia', '600 g', 'GRC-BISC-018', '1905', 135, 18, true, 110, 26, 'pcs', 5, 'Crisp butter cashew cookies'],
  ['Kissan Fresh Tomato Ketchup 950g', 'Grocery', 'Kissan', '950 g', 'GRC-SAUC-019', '2103', 145, 12, true, 116, 18, 'pcs', 5, 'Rich tomato ketchup squeeze bottle'],
  ['Dabur Honey Squeezy 400g', 'Grocery', 'Dabur', '400 g', 'GRC-HONE-020', '0409', 225, 5, true, 182, 15, 'pcs', 5, 'Pure natural floral honey'],
  ['Haldiram Aloo Bhujia 400g', 'Grocery', 'Haldiram', '400 g', 'GRC-SNCK-021', '2106', 110, 12, true, 88, 33, 'pcs', 6, 'Crispy spiced potato sev snack'],
  ['Lays Classic Salted Chips 90g', 'Grocery', 'Lays', '90 g', 'GRC-SNCK-022', '2005', 50, 12, true, 39, 4, 'pcs', 5, 'Salted crispy potato wafers'],
  ['Kelloggs Corn Flakes 875g', 'Grocery', 'Kelloggs', '875 g', 'GRC-CERE-023', '1904', 345, 18, true, 280, 11, 'pcs', 4, 'Golden toasted breakfast flakes'],
  ['Quaker Rolled Oats 1kg', 'Grocery', 'Quaker', '1 kg', 'GRC-OATS-024', '1104', 199, 5, true, 160, 21, 'pcs', 5, 'Wholegrain quick cooking oats'],
  ['Real Mixed Fruit Juice 1L', 'Grocery', 'Real', '1 L', 'GRC-JUIC-025', '2009', 125, 12, true, 98, 25, 'litre', 5, 'No added preservatives fruit beverage'],
  ['Coca-Cola PET Bottle 2.25L', 'Grocery', 'Coca-Cola', '2.25 L', 'GRC-BEV-026', '2202', 99, 28, true, 78, 30, 'litre', 6, 'Sparkling soft drink party bottle'],
  ['Bisleri Mineral Water 1L Case', 'Grocery', 'Bisleri', '1 L', 'GRC-WATR-027', '2201', 20, 18, true, 14, 110, 'litre', 20, 'Packaged drinking water bottle'],
  ['Sugar Refined Granulated 1kg', 'Grocery', 'Madhur', '1 kg', 'GRC-SUGR-028', '1701', 56, 5, true, 47, 48, 'kg', 10, 'Sulphur-free crystal white sugar'],
  ['Organic Raw Almonds 500g', 'Grocery', 'Nutraj', '500 g', 'GRC-DRYF-029', '0802', 495, 12, true, 410, 3, 'pcs', 5, 'California whole almonds pouch'],
  ['Cadbury Dairy Milk Silk 150g', 'Grocery', 'Cadbury', '150 g', 'GRC-CHOC-030', '1806', 185, 18, true, null, 20, 'pcs', 5, 'Smooth milk chocolate bar'],

  // Clothes (26 items)
  ['Cotton Crew Neck T-Shirt', 'Clothes', 'Allen Solly', 'M / Navy', 'CLT-TSHT-031', '6109', 699, 5, true, 420, 18, 'pcs', 5, '100% combed cotton regular fit tee'],
  ['Polo Collar Cotton T-Shirt', 'Clothes', 'US Polo Assn', 'L / White', 'CLT-POLO-032', '6105', 1299, 12, true, 780, 14, 'pcs', 4, 'Pique knit short sleeve polo'],
  ['Slim Fit Stretch Denim Jeans', 'Clothes', 'Levis', '32 / Indigo', 'CLT-JEAN-033', '6203', 2499, 12, true, 1520, 11, 'pcs', 3, 'Mid-rise stretchable dark wash denim'],
  ['Formal Oxford Cotton Shirt', 'Clothes', 'Van Heusen', '40 / Sky Blue', 'CLT-SHRT-034', '6205', 1799, 12, true, 1080, 9, 'pcs', 3, 'Wrinkle-resistant office formal shirt'],
  ['Chino Tapered Trousers', 'Clothes', 'Peter England', '34 / Khaki', 'CLT-CHIN-035', '6203', 1599, 12, true, 960, 12, 'pcs', 4, 'Cotton twill casual office chinos'],
  ['Fleece Zip-Up Hoodie', 'Clothes', 'Puma', 'L / Charcoal', 'CLT-HOOD-036', '6110', 2299, 12, true, 1380, 7, 'pcs', 3, 'Warm brushed cotton fleece jacket'],
  ['Linen Mandarin Collar Kurta', 'Clothes', 'Fabindia', 'M / Ivory', 'CLT-KURT-037', '6205', 1990, 12, true, 1180, 8, 'pcs', 3, 'Breathable festive linen kurta'],
  ['Womens Cotton Printed Kurti', 'Clothes', 'Biba', 'M / Teal', 'CLT-KRTI-038', '6204', 1199, 12, true, 710, 15, 'pcs', 5, 'A-line ethnic cotton printed kurti'],
  ['Womens High-Rise Jeggings', 'Clothes', 'Vero Moda', 'S / Black', 'CLT-JEGG-039', '6204', 1399, 12, true, 820, 10, 'pcs', 4, 'Ankle length stretch denim jeggings'],
  ['Kids Cotton Graphic Tee', 'Clothes', 'Gini & Jony', '8Y / Red', 'CLT-KIDS-040', '6109', 499, 5, true, 285, 22, 'pcs', 5, 'Soft breathable kids everyday t-shirt'],
  ['Kids Denim Shorts', 'Clothes', 'UCB Kids', '6Y / Blue', 'CLT-KSHR-041', '6203', 799, 5, true, 460, 13, 'pcs', 5, 'Adjustable waist casual shorts'],
  ['Mens Cotton Track Pants', 'Clothes', 'Nike', 'M / Black', 'CLT-TRCK-042', '6103', 1895, 12, true, 1150, 4, 'pcs', 5, 'Elastic cuff athletic joggers'],
  ['Mens Checkered Flannel Shirt', 'Clothes', 'Roadster', 'L / Olive', 'CLT-FLAN-043', '6205', 1199, 12, true, 690, 16, 'pcs', 4, 'Brushed cotton casual shirt'],
  ['Womens Rayon Palazzo Pants', 'Clothes', 'Aurelia', 'Free / Beige', 'CLT-PALZ-044', '6204', 699, 5, true, 410, 19, 'pcs', 5, 'Wide leg breathable ethnic bottom'],
  ['Mens Pack of 3 Cotton Briefs', 'Clothes', 'Jockey', 'L / Assorted', 'CLT-INNR-045', '6107', 549, 5, true, 360, 28, 'pcs', 6, 'Combed cotton everyday innerwear'],
  ['Womens Cotton Lounge Set', 'Clothes', 'Marks & Spencer', 'M / Lavender', 'CLT-LNGW-046', '6108', 1799, 12, true, 1090, 6, 'pcs', 3, 'Two-piece soft knit sleepwear'],
  ['Mens Quilted Puffer Vest', 'Clothes', 'Wildcraft', 'XL / Navy', 'CLT-VEST-047', '6201', 2199, 12, true, 1350, 2, 'pcs', 5, 'Lightweight windproof winter vest'],
  ['Unisex Ankle Athletic Socks 3pk', 'Clothes', 'Adidas', 'Free / White', 'CLT-SOCK-048', '6115', 499, 5, true, 290, 40, 'pair', 8, 'Cushioned cotton sports socks'],
  ['Silk Blend Dupatta Stole', 'Clothes', 'W for Woman', '2.25m / Maroon', 'CLT-DUPT-049', '6214', 899, 5, true, 520, 11, 'pcs', 4, 'Woven gold border festive dupatta'],
  ['Mens Slim Formal Trousers', 'Clothes', 'Raymond', '32 / Charcoal', 'CLT-TRSR-050', '6203', 2199, 12, true, 1390, 10, 'pcs', 3, 'Poly-viscose crease-free trousers'],
  ['Mens Thermal Top Full Sleeve', 'Clothes', 'Lux Inferno', 'M / Grey', 'CLT-THRM-051', '6109', 599, 5, true, 355, 17, 'pcs', 5, 'Cotton-rich winter thermal layer'],
  ['Girls Floral Summer Frock', 'Clothes', 'Mothercare', '4Y / Pink', 'CLT-FRCK-052', '6204', 999, 5, true, null, 9, 'pcs', 4, '100% organic cotton sleeveless dress'],
  ['Denim Trucker Jacket', 'Clothes', 'Pepe Jeans', 'M / Washed Blue', 'CLT-JACK-053', '6201', 3299, 12, true, 2050, 5, 'pcs', 3, 'Classic button-front denim jacket'],
  ['Cotton Oversized Tee', 'Clothes', 'H&M', 'S / Sage', 'CLT-OTEE-054', '6109', 799, 5, true, 460, 14, 'pcs', 5, 'Drop-shoulder heavy jersey tee'],
  ['Cotton Oversized Tee', 'Clothes', 'H&M', 'M / Black', 'CLT-OTEE-055', '6109', 799, 5, true, 460, 12, 'pcs', 5, 'Drop-shoulder heavy jersey tee'],
  ['Cotton Oversized Tee', 'Clothes', 'H&M', 'L / Cream', 'CLT-OTEE-056', '6109', 799, 5, true, 460, 3, 'pcs', 5, 'Drop-shoulder heavy jersey tee'],

  // Footwear (18 items)
  ['Running Mesh Sneakers', 'Footwear', 'Nike', 'UK 9 / Black', 'FTW-RUN-057', '6404', 3995, 18, true, 2550, 8, 'pair', 3, 'Lightweight breathable cushioned trainers'],
  ['Ultraboost Daily Trainers', 'Footwear', 'Adidas', 'UK 8 / Grey', 'FTW-TRN-058', '6404', 4499, 18, true, 2890, 6, 'pair', 3, 'Responsive foam running shoes'],
  ['Classic Canvas Low Sneakers', 'Footwear', 'Converse', 'UK 7 / White', 'FTW-CNV-059', '6404', 2799, 18, true, 1780, 10, 'pair', 4, 'Vulcanized rubber sole lace-up sneakers'],
  ['Mens Leather Oxford Formal Shoes', 'Footwear', 'Bata', 'UK 9 / Tan', 'FTW-FRM-060', '6403', 2499, 18, true, 1540, 11, 'pair', 4, 'Genuine leather office dress shoes'],
  ['Mens Leather Loafers Slip-On', 'Footwear', 'Woodland', 'UK 8 / Brown', 'FTW-LOF-061', '6403', 3195, 18, true, 2020, 7, 'pair', 3, 'Hand-stitched casual nubuck loafers'],
  ['Womens Block Heel Sandals', 'Footwear', 'Metro', 'UK 5 / Beige', 'FTW-SND-062', '6402', 1690, 18, true, 990, 9, 'pair', 3, 'Cushioned footbed festive sandals'],
  ['Lightweight Eva Flip Flops', 'Footwear', 'Sparx', 'UK 9 / Navy', 'FTW-FLP-063', '6402', 349, 12, true, 210, 26, 'pair', 6, 'Water-resistant daily wear slippers'],
  ['Clogs Molded Comfort Footwear', 'Footwear', 'Crocs', 'UK 8 / Slate', 'FTW-CLG-064', '6401', 2995, 18, true, 1850, 12, 'pair', 4, 'Ventilated lightweight molded clogs'],
  ['Trekking Grip Outdoor Boots', 'Footwear', 'Quechua', 'UK 10 / Olive', 'FTW-TRK-065', '6403', 3499, 18, true, 2240, 4, 'pair', 5, 'High-traction mountain trail boots'],
  ['Womens Knit Walking Slip-Ons', 'Footwear', 'Skechers', 'UK 6 / Mauve', 'FTW-WLK-066', '6404', 3799, 18, true, 2410, 7, 'pair', 3, 'Memory foam arch-fit walking shoes'],
  ['Kids Velcro School Shoes', 'Footwear', 'Liberty', 'UK 2 / Black', 'FTW-SCH-067', '6403', 699, 12, true, 430, 18, 'pair', 5, 'Durable non-marking sole school shoes'],
  ['Mens Sports Badminton Court Shoe', 'Footwear', 'Yonex', 'UK 9 / Blue', 'FTW-CRT-068', '6404', 2590, 18, true, 1680, 6, 'pair', 3, 'Non-marking gum rubber indoor shoe'],
  ['Orthopedic Cushioned Home Slides', 'Footwear', 'Relaxo', 'UK 8 / Grey', 'FTW-SLD-069', '6402', 399, 12, true, 245, 31, 'pair', 6, 'Soft EVA contoured indoor slides'],
  ['Womens Kolhapuri Ethnic Flats', 'Footwear', 'Mochi', 'UK 6 / Gold', 'FTW-ETH-070', '6403', 1290, 18, true, 760, 0, 'pair', 4, 'Handcrafted cushioned ethnic flats'],
  ['Unisex Rainproof PVC Boots', 'Footwear', 'Duckback', 'UK 8 / Black', 'FTW-RAN-071', '6401', 649, 12, true, 405, 13, 'pair', 4, 'Monsoon waterproof calf-height boots'],
  ['Mens Suede Chelsea Boots', 'Footwear', 'Red Tape', 'UK 9 / Espresso', 'FTW-CHS-072', '6403', 2899, 18, true, 1790, 5, 'pair', 3, 'Side-gusset ankle dress boots'],
  ['Womens Ballet Flat Ballerinas', 'Footwear', 'Catwalk', 'UK 5 / Maroon', 'FTW-BAL-073', '6403', 1199, 18, true, null, 8, 'pair', 4, 'Flexible cushioned daily ballet flats'],
  ['Mens Synthetic Leather Sandals', 'Footwear', 'Paragon', 'UK 9 / Brown', 'FTW-MSN-074', '6402', 599, 12, true, 370, 21, 'pair', 5, 'Dual hook-and-loop comfort sandals'],

  // Electronics (24 items)
  ['USB-C 65W GaN Fast Charger', 'Electronics', 'Anker', '65W Dual Port', 'ELC-CHRG-075', '8504', 2499, 18, true, 1680, 15, 'pcs', 5, 'Compact PD fast charger for phones and laptops'],
  ['Braided USB-C to C Cable 1.5m', 'Electronics', 'Belkin', '1.5 m', 'ELC-CABL-076', '8544', 699, 18, true, 390, 36, 'pcs', 8, 'Nylon braided 60W fast data cable'],
  ['TWS Bluetooth Earbuds ANC', 'Electronics', 'boAt', 'Black', 'ELC-TWSE-077', '8518', 1799, 18, true, 1120, 18, 'pcs', 5, 'Active noise cancellation wireless earbuds'],
  ['10000mAh Li-Po Power Bank 22.5W', 'Electronics', 'Mi', '10000 mAh', 'ELC-PWRB-078', '8507', 1299, 18, true, 890, 20, 'pcs', 5, 'Dual output fast charging power bank'],
  ['Wireless Optical Mouse 1600DPI', 'Electronics', 'Logitech', 'Matte Grey', 'ELC-MOUS-079', '8471', 795, 18, true, 540, 24, 'pcs', 5, 'Silent click 2.4GHz USB nano receiver mouse'],
  ['USB Keyboard & Mouse Combo', 'Electronics', 'Dell', 'Wired Black', 'ELC-KYBD-080', '8471', 1199, 18, false, 840, 11, 'pcs', 4, 'Full-size spill-resistant office keyboard kit'],
  ['64GB Class 10 microSDXC Card', 'Electronics', 'SanDisk', '64 GB', 'ELC-SDCD-081', '8523', 525, 18, true, 365, 29, 'pcs', 6, '140MB/s UHS-I memory card with adapter'],
  ['128GB USB 3.2 Metal Pen Drive', 'Electronics', 'Kingston', '128 GB', 'ELC-USBF-082', '8523', 899, 18, true, 630, 16, 'pcs', 5, 'Compact metallic flash drive'],
  ['24-inch Full HD IPS Monitor', 'Electronics', 'LG', '24 in / HDMI', 'ELC-MONI-083', '8528', 8999, 18, false, 7200, 4, 'pcs', 3, '75Hz anti-glare office LED monitor'],
  ['Smart LED Bulb 9W WiFi RGB', 'Electronics', 'Philips', '9W B22', 'ELC-BULB-084', '8539', 599, 18, true, 385, 27, 'pcs', 6, 'App and voice controlled smart bulb'],
  ['4-Socket Surge Protector Strip', 'Electronics', 'GM Modular', '2 m Cord', 'ELC-EXTN-085', '8536', 449, 18, true, 290, 22, 'pcs', 5, 'Master switch heavy duty power extension'],
  ['Portable Bluetooth Speaker 10W', 'Electronics', 'JBL', 'Teal', 'ELC-SPKR-086', '8518', 2499, 18, true, 1690, 9, 'pcs', 4, 'IPX7 waterproof outdoor mini speaker'],
  ['1080p USB Webcam with Mic', 'Electronics', 'Logitech', 'Full HD', 'ELC-WCAM-087', '8525', 2695, 18, false, 1890, 7, 'pcs', 3, 'Auto-light correction meeting camera'],
  ['HDMI 2.1 Ultra High Speed 2m', 'Electronics', 'Amazon Basics', '2 m', 'ELC-HDMI-088', '8544', 499, 18, true, 280, 19, 'pcs', 5, '4K 120Hz braided HDMI display cable'],
  ['Digital Kitchen Weighing Scale', 'Electronics', 'HealthSense', '10 kg Max', 'ELC-SCAL-089', '8423', 699, 18, true, 420, 14, 'pcs', 4, 'LCD tare function precision food scale'],
  ['Dual Band WiFi 6 Router AX1500', 'Electronics', 'TP-Link', 'AX1500', 'ELC-ROUT-090', '8517', 2899, 18, false, 2150, 6, 'pcs', 3, 'Gigabit dual-band wireless router'],
  ['AA Alkaline Batteries 8-Pack', 'Electronics', 'Duracell', '8 Pack', 'ELC-BATT-091', '8506', 299, 18, true, 205, 42, 'pcs', 8, 'Long-lasting leakproof AA cells'],
  ['Type-C to 3.5mm Audio Adapter', 'Electronics', 'Samsung', 'White', 'ELC-ADPT-092', '8544', 599, 18, true, 360, 3, 'pcs', 5, 'DAC digital headphone jack dongle'],
  ['Adjustable Aluminum Laptop Stand', 'Electronics', 'Portronics', 'Silver', 'ELC-STND-093', '7616', 749, 18, true, 440, 17, 'pcs', 5, 'Foldable 6-angle ergonomic desk riser'],
  ['Smartwatch 1.8in AMOLED Call', 'Electronics', 'Noise', 'Jet Black', 'ELC-WTCH-094', '8517', 2499, 18, true, 1650, 10, 'pcs', 4, 'Bluetooth calling fitness smartwatch'],
  ['USB-C 6-in-1 Multiport Hub', 'Electronics', 'Ugreen', 'HDMI + 3 USB', 'ELC-HUB-095', '8471', 1699, 18, false, 1120, 8, 'pcs', 4, '4K HDMI, SD card, and PD passthrough hub'],
  ['Smart Plug 16A Energy Monitor', 'Electronics', 'Wipro', '16A Heavy', 'ELC-PLUG-096', '8536', 849, 18, true, 560, 12, 'pcs', 4, 'WiFi heavy appliance smart socket'],
  ['1TB Portable External SSD', 'Electronics', 'Samsung', '1 TB', 'ELC-SSDD-097', '8471', 7999, 18, false, null, 2, 'pcs', 3, 'USB 3.2 Gen 2 rugged external drive'],
  ['Wired In-Ear Headset with Mic', 'Electronics', 'JBL', '3.5mm Black', 'ELC-HDST-098', '8518', 599, 18, true, 390, 25, 'pcs', 6, 'Deep bass tangle-free flat cable earphones'],

  // Other / Stationery / Personal Care / Home & Kitchen (22 items)
  ['Spiral A4 Ruled Notebook 300p', 'Stationery', 'Classmate', 'Single', 'STN-NTBK-099', '4820', 145, 12, true, 98, 60, 'pcs', 10, 'Thick 70gsm bright smooth ruled notebook'],
  ['Blue Ballpoint Pens 10-Pack', 'Stationery', 'Reynolds', 'Blue 10pk', 'STN-PENS-100', '9608', 95, 18, true, 64, 48, 'pcs', 10, 'Smooth flow fine-tip office pens'],
  ['Permanent Marker Black 4-Pack', 'Stationery', 'Camlin', '4 Pack', 'STN-MARK-101', '9608', 110, 18, true, 75, 24, 'pcs', 5, 'Quick-dry waterproof bullet tip markers'],
  ['A4 Copier Paper 75 GSM 500s', 'Stationery', 'JK Copier', '500 Sheets', 'STN-PAPR-102', '4802', 310, 12, true, 245, 32, 'pcs', 6, 'Jam-free bright white office printing ream'],
  ['Clear Packing Tape 48mm x 65m', 'Other', '3M', '65 m', 'OTH-TAPE-103', '3919', 75, 18, true, 48, 55, 'pcs', 10, 'Heavy duty carton sealing BOPP tape'],
  ['Thermal Billing Paper Roll 80mm', 'Other', 'Desmat', '80mm x 50m', 'OTH-ROLL-104', '4811', 65, 18, true, 42, 70, 'pcs', 15, 'High-contrast BPA-free POS receipt roll'],
  ['Barcode Self-Adhesive Labels', 'Other', 'Oddy', '1000 Labels', 'OTH-LABL-105', '4821', 280, 18, true, 195, 18, 'pcs', 5, '50x25mm thermal barcode sticker roll'],
  ['Stainless Steel Thermos Flask 1L', 'Home & Kitchen', 'Milton', '1 L / Silver', 'HMK-FLSK-106', '9617', 899, 18, true, 590, 14, 'pcs', 4, '24-hour hot and cold vacuum insulated bottle'],
  ['Non-Stick Granite Fry Pan 24cm', 'Home & Kitchen', 'Prestige', '24 cm', 'HMK-FPAN-107', '7615', 1099, 12, true, 740, 9, 'pcs', 3, 'Induction-compatible PFOA-free fry pan'],
  ['Borosilicate Glass Lunch Box 3pk', 'Home & Kitchen', 'Borosil', '3 x 400ml', 'HMK-LUNC-108', '7013', 995, 18, true, 660, 11, 'pcs', 4, 'Microwave-safe airtight leakproof set'],
  ['Electric Kettle 1.5L Steel', 'Home & Kitchen', 'Pigeon', '1.5 L', 'HMK-KETL-109', '8516', 799, 18, true, 525, 15, 'pcs', 4, 'Auto shut-off rapid boil electric kettle'],
  ['Microfiber Cleaning Cloths 5pk', 'Home & Kitchen', 'Scotch-Brite', '5 Pack', 'HMK-CLTH-110', '6307', 249, 12, true, 160, 30, 'pcs', 6, 'Lint-free absorbent kitchen and glass wipes'],
  ['Aloe Vera Moisturizing Gel 300ml', 'Personal Care', 'Patanjali', '300 ml', 'PRC-ALOE-111', '3304', 180, 18, true, 132, 22, 'pcs', 5, 'Soothing herbal skin hydrating gel'],
  ['Anti-Dandruff Shampoo 650ml', 'Personal Care', 'Head & Shoulders', '650 ml', 'PRC-SHMP-112', '3305', 520, 18, true, 410, 16, 'pcs', 5, 'Cool menthol daily scalp care shampoo'],
  ['Dettol Antiseptic Liquid 550ml', 'Personal Care', 'Dettol', '550 ml', 'PRC-ANTS-113', '3004', 245, 12, true, 198, 25, 'pcs', 5, 'First aid and hygiene disinfectant solution'],
  ['Colgate Strong Teeth Paste 500g', 'Personal Care', 'Colgate', '500 g', 'PRC-TOOT-114', '3306', 255, 18, true, 204, 28, 'pcs', 6, 'Amino shakti cavity protection toothpaste'],
  ['Nivea Soft Light Moisturizer 300ml', 'Personal Care', 'Nivea', '300 ml', 'PRC-CREM-115', '3304', 410, 18, true, 325, 19, 'pcs', 5, 'Vitamin E non-greasy daily face and hand cream'],
  ['N95 Particulate Mask 5-Pack', 'Personal Care', '3M', '5 Pack', 'PRC-MASK-116', '6307', 350, 5, true, 240, 2, 'pcs', 5, '5-layer breathable filter mask pack'],
  ['Dishwash Concentrated Gel 750ml', 'Home & Kitchen', 'Vim', '750 ml', 'HMK-DISH-117', '3402', 175, 18, true, 138, 34, 'pcs', 6, 'Lemon active grease cutting dish gel'],
  ['Surf Excel Matic Liquid 2L', 'Home & Kitchen', 'Surf Excel', '2 L', 'HMK-DTRG-118', '3402', 399, 18, true, 320, 21, 'litre', 5, 'Top-load liquid laundry detergent'],
  ['Silver Plated Pooja Coin 10g', 'Other', 'MMTC', '10 g', 'OTH-COIN-119', '7106', 1250, 3, true, 1080, 5, 'pcs', 3, '999 purity bullion gift coin (3% GST slab)'],
  ['22K Gold Festive Pendant 2g', 'Other', 'Malabar', '2 g', 'OTH-GOLD-120', '7113', 16400, 3, true, null, 0, 'pcs', 2, 'Hallmarked jewellery item (3% GST slab)'],
];

async function seedProducts() {
  const rows = RAW_PRODUCTS.map((item, idx) => {
    const [
      name,
      category,
      brand,
      variant,
      sku,
      hsn_code,
      price,
      gst_percent,
      price_includes_gst,
      cost_price,
      stock_quantity,
      unit,
      low_stock_threshold,
      description,
    ] = item;

    return {
      barcode: makeEan13(idx + 1),
      name,
      price,
      gst_percent,
      price_includes_gst,
      category,
      brand,
      variant,
      sku,
      hsn_code,
      cost_price,
      stock_quantity,
      unit,
      low_stock_threshold,
      description,
    };
  });

  // Insert in chunks of 40 and skip existing barcodes cleanly
  let insertedOrExisting = 0;
  for (let i = 0; i < rows.length; i += 40) {
    const chunk = rows.slice(i, i + 40);
    const { error } = await supabase
      .from('products')
      .upsert(chunk, { onConflict: 'barcode', ignoreDuplicates: true });

    if (error) {
      throw new Error(`Batch ${i / 40 + 1} failed: ${error.message}`);
    }
    insertedOrExisting += chunk.length;
  }

  // Link the two Cotton Oversized Tee variants (#55 and #56) under #54 for Clothes variant showcase
  const { data: parentRow } = await supabase
    .from('products')
    .select('id')
    .eq('barcode', rows[53].barcode)
    .maybeSingle();

  if (parentRow?.id) {
    const childBarcodes = [rows[54].barcode, rows[55].barcode];
    await supabase
      .from('products')
      .update({ parent_product_id: parentRow.id })
      .in('barcode', childBarcodes)
      .is('parent_product_id', null);
  }

  const { count } = await supabase
    .from('products')
    .select('*', { count: 'exact', head: true });

  console.log(
    `Processed ${insertedOrExisting} dummy product records. Total products in database: ${count ?? 'unknown'}.`,
  );
}

seedProducts().catch((err) => {
  console.error(err);
  process.exit(1);
});
