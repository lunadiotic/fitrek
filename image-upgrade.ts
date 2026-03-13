import fs from 'fs';
import path from 'path';

// ==========================================
// 🔑 KONFIGURASI
// ==========================================
const RAPID_API_KEY = "9ce7cd5a64mshf39c37200d6a51ep1861c9jsne16bf86b6daa";
const EQUIPMENT = "smith machine"; // Ganti sesuai JSON yang ingin di-upgrade

const DATA_FILE = path.join(process.cwd(), 'data', `exercise-library-${EQUIPMENT}.json`);
const IMAGE_DIR = path.join(process.cwd(), 'public', 'exercises');
const STATE_FILE = path.join(process.cwd(), 'data', `upgrade-state-${EQUIPMENT}.json`);

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Ambil index terakhir jika skrip sebelumnya terhenti
function getStartIndex(): number {
  if (fs.existsSync(STATE_FILE)) {
    const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'));
    return state.lastIndex || 0;
  }
  return 0;
}

function saveState(index: number) {
  fs.writeFileSync(STATE_FILE, JSON.stringify({ equipment: EQUIPMENT, lastIndex: index }));
}

async function upgradeImages() {
  if (!fs.existsSync(DATA_FILE)) {
    console.error(`❌ File data ${DATA_FILE} tidak ditemukan! Pastikan nama equipment benar.`);
    return;
  }

  // Baca data JSON yang sudah kamu kumpulkan
  const exercises = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
  const startIndex = getStartIndex();
  
  console.log(`🚀 Memulai Upgrade Resolusi Gambar ke 720p untuk [${EQUIPMENT.toUpperCase()}]`);
  console.log(`📊 Total data: ${exercises.length} gerakan. Mulai dari index ke-${startIndex}...`);

  for (let i = startIndex; i < exercises.length; i++) {
    const ex = exercises[i];
    const exerciseId = ex.id;
    const fileName = `${exerciseId}.gif`;
    const absoluteImagePath = path.join(IMAGE_DIR, fileName);

    console.log(`\n[${i + 1}/${exercises.length}] 🔄 Meng-upgrade: ${ex.name.toUpperCase()}`);
    
    // Tembak URL API dengan resolusi 720
    const imageUrl = `https://exercisedb.p.rapidapi.com/image?resolution=720&exerciseId=${exerciseId}`;
    
    const imageRes = await fetch(imageUrl, {
      headers: {
        'X-RapidAPI-Key': RAPID_API_KEY,
        'X-RapidAPI-Host': 'exercisedb.p.rapidapi.com'
      }
    });

    // Deteksi Limit RapidAPI
    if (imageRes.status === 429) {
      console.log(`\n🚨 Kena Limit API (Error 429)! Menyimpan progress di index ${i}...`);
      saveState(i); // Simpan index agar besok bisa lanjut
      process.exit(1);
    }

    if (imageRes.ok) {
      const buffer = Buffer.from(await imageRes.arrayBuffer());
      // Ini akan otomatis menimpa file .gif 180p lama dengan yang 720p baru
      fs.writeFileSync(absoluteImagePath, buffer);
      console.log(`   ✅ Berhasil ditimpa dengan 720p!`);
    } else {
      console.log(`   ⚠️ Gagal mengunduh gambar 720p untuk ${ex.name} (Status: ${imageRes.status})`);
    }

    // Simpan progress setiap berhasil 1 gambar
    saveState(i + 1);
    
    // Jeda 1 detik agar tidak dikira spam
    await sleep(1000); 
  }

  console.log(`\n🎉 SELESAI! Semua gambar untuk ${EQUIPMENT} berhasil di-upgrade ke 720p.`);
  // Bersihkan file state jika sudah selesai 100%
  if (fs.existsSync(STATE_FILE)) fs.unlinkSync(STATE_FILE);
}

upgradeImages();