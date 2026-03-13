import fs from 'fs';
import path from 'path';

// ==========================================
// 🔑 KONFIGURASI API KEY
// ==========================================
const RAPID_API_KEY = "";
const YOUTUBE_API_KEY = "";

const EQUIPMENT = "body weight";
const LIMIT_PER_PAGE = 10;

// Setup Direktori Output
const IMAGE_DIR = path.join(process.cwd(), 'public', 'exercises');
const DATA_DIR = path.join(process.cwd(), 'data');
const OUTPUT_FILE = path.join(DATA_DIR, `exercise-library-${EQUIPMENT}.json`);

// 📄 File untuk mencatat titik terakhir dan error
const STATE_FILE = path.join(DATA_DIR, `resume-state-${EQUIPMENT}.json`);
const ERROR_LOG_FILE = path.join(process.cwd(), 'api-limit-log.txt');

if (!fs.existsSync(IMAGE_DIR)) fs.mkdirSync(IMAGE_DIR, { recursive: true });
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// Fungsi Jeda dengan "Jitter" (waktu acak) agar tidak terdeteksi sebagai spammer
const sleep = (ms: number) => {
  const jitter = Math.floor(Math.random() * 300); // Tambahan acak 0-300ms
  return new Promise(resolve => setTimeout(resolve, ms + jitter));
};

// Fungsi utilitas untuk mencatat error
function logLimitError(source: string, page: number, message: string) {
  const time = new Date().toLocaleString();
  const logMessage = `[${time}] LIMIT HIT - Source: ${source} | Page: ${page} | Message: ${message}\n`;
  fs.appendFileSync(ERROR_LOG_FILE, logMessage);
  console.log(`\n🚨 Kena Limit API (${source})! Cek file api-limit-log.txt`);
}

// Mengambil halaman terakhir yang sukses dari file state
function getStartPage(): number {
  if (fs.existsSync(STATE_FILE)) {
    const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'));
    return state.nextPage || 0;
  }
  return 0; // Mulai dari 0 jika belum pernah jalan
}

// Menyimpan halaman ke file state
function saveState(page: number) {
  fs.writeFileSync(STATE_FILE, JSON.stringify({ equipment: EQUIPMENT, nextPage: page }));
}

async function buildLibraryAuto() {
  let page = getStartPage();
  console.log(`🚀 Memulai Auto-Scraper untuk [${EQUIPMENT.toUpperCase()}]`);
  console.log(`📍 Melanjutkan dari Halaman ${page}...`);
  
  // BACA DATA LAMA (AGAR TIDAK OVERWRITE)
  let finalLibrary: any[] = [];
  if (fs.existsSync(OUTPUT_FILE)) {
    const existingData = fs.readFileSync(OUTPUT_FILE, 'utf-8');
    finalLibrary = JSON.parse(existingData);
    console.log(`📦 Ditemukan ${finalLibrary.length} gerakan di file JSON lama. Data akan digabungkan.`);
  }

  try {
    // LOOPING TANPA BATAS (BERHENTI JIKA DATA HABIS ATAU KENA LIMIT)
    while (true) {
      const offset = page * LIMIT_PER_PAGE;
      console.log(`\n================================================`);
      console.log(`📑 MENGAMBIL HALAMAN ${page} (Offset: ${offset})`);
      console.log(`================================================`);

      const listRes = await fetch(`https://exercisedb.p.rapidapi.com/exercises/equipment/${encodeURIComponent(EQUIPMENT)}?limit=${LIMIT_PER_PAGE}&offset=${offset}`, {
        headers: {
          'X-RapidAPI-Key': RAPID_API_KEY,
          'X-RapidAPI-Host': 'exercisedb.p.rapidapi.com'
        }
      });
      
      // Deteksi Limit RapidAPI (Data List)
      if (listRes.status === 429) {
        logLimitError("RapidAPI Data List", page, "Too Many Requests (Batas Kuota Bulanan/Rate Limit per detik)");
        saveState(page);
        process.exit(1); 
      }
      if (!listRes.ok) throw new Error(`RapidAPI Error: ${listRes.status}`);
      
      const exercises = await listRes.json();

      // CEK APAKAH DATA SUDAH HABIS
      if (!exercises || exercises.length === 0) {
        console.log(`\n🏁 SEMUA DATA UNTUK [${EQUIPMENT.toUpperCase()}] SUDAH HABIS DITARIK!`);
        // Hapus file state karena kategori ini sudah selesai
        if (fs.existsSync(STATE_FILE)) fs.unlinkSync(STATE_FILE);
        break; // Keluar dari loop while
      }

      for (const ex of exercises) {
        console.log(`\n⏳ Memproses: ${ex.name.toUpperCase()}`);
        
        // Cek apakah data ini sudah ada di JSON lama
        const isExistInDB = finalLibrary.some(item => item.id === ex.id);
        if (isExistInDB) {
           console.log(`   ⏭️ Data sudah ada di JSON, skip pencarian YouTube...`);
           continue; 
        }

        const exerciseId = ex.id;
        const fileName = `${exerciseId}.gif`;
        const localImagePath = `/exercises/${fileName}`;
        const absoluteImagePath = path.join(IMAGE_DIR, fileName);
        
        // A. DOWNLOAD GAMBAR
        if (fs.existsSync(absoluteImagePath)) {
          console.log(`   ✅ Gambar sudah ada di hardisk, skip API gambar...`);
        } else {
          console.log(`   ➔ Mengunduh gambar GIF...`);
          const imageUrl = `https://exercisedb.p.rapidapi.com/image?resolution=180&exerciseId=${exerciseId}`;
          const imageRes = await fetch(imageUrl, {
            headers: {
              'X-RapidAPI-Key': RAPID_API_KEY,
              'X-RapidAPI-Host': 'exercisedb.p.rapidapi.com'
            }
          });

          // Deteksi Limit RapidAPI (Gambar)
          if (imageRes.status === 429) {
            logLimitError("RapidAPI Image Download", page, `Gagal di gambar ${ex.name}`);
            saveState(page); // Tetap save page ini agar bisa diulang
            process.exit(1);
          }

          if (imageRes.ok) {
            const buffer = Buffer.from(await imageRes.arrayBuffer());
            fs.writeFileSync(absoluteImagePath, buffer);
          } else {
            console.log(`   ⚠️ Gagal mengunduh gambar untuk ${ex.name}`);
          }
          await sleep(1000); 
        }

        // B. CARI VIDEO YOUTUBE SHORTS
        // console.log(`   ➔ Mencari tutorial YouTube Shorts...`);
        // const searchQuery = encodeURIComponent(`${ex.name} exercise form tutorial #shorts`);
        // const ytUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${searchQuery}&type=video&videoDuration=short&maxResults=1&key=${YOUTUBE_API_KEY}`;
        
        // const ytRes = await fetch(ytUrl);
        
        // // Deteksi Limit YouTube (Quota Exceeded / Forbidden)
        // if (ytRes.status === 403) {
        //   logLimitError("YouTube API", page, "Quota harian 10.000 unit habis.");
        //   saveState(page);
        //   process.exit(1);
        // }

        // const ytData = await ytRes.json();
        // const videoId = ytData.items?.[0]?.id?.videoId || null;
        const videoId = null;
        // if (videoId) {
        //   console.log(`   ✅ Video YouTube ditemukan: ${videoId}`);
        // } else {
        //   console.log(`   ⚠️ Video tidak ditemukan.`);
        // }

        await sleep(1000);

        // C. MASUKKAN KE ARRAY PUSTAKA
        finalLibrary.push({
          id: exerciseId,
          name: ex.name,
          bodyPart: ex.bodyPart || "",
          targetMuscle: ex.target || "",
          secondaryMuscles: ex.secondaryMuscles || [],
          equipment: ex.equipment || "",
          instructions: ex.instructions || [],
          description: ex.description || "",
          difficulty: ex.difficulty || "intermediate",
          category: ex.category || "strength",
          gifUrl: localImagePath,
          youtubeVideoId: videoId,
        });
      }
      
      console.log(`✅ Halaman ${page} selesai.`);
      
      // Simpan JSON & State
      fs.writeFileSync(OUTPUT_FILE, JSON.stringify(finalLibrary, null, 2));
      
      // Pindah ke halaman berikutnya
      page++;
      saveState(page);
      
      console.log(`💾 Progress disimpan. Melanjut ke halaman ${page}...`);
      await sleep(2000); 
    }

    console.log(`\n🎉 SELESAI SEMPURNA! Total database saat ini: ${finalLibrary.length} gerakan.`);

  } catch (error) {
    console.error("\n❌ Terjadi kesalahan fatal:", error);
  }
}

buildLibraryAuto();