import React, { useState, useEffect, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, addDoc, onSnapshot, query, orderBy, doc, getDoc, updateDoc, deleteDoc } from 'firebase/firestore';

// ====================================================================
// PENTING: GANTI OBJEK firebaseConfig DI BAWAH DENGAN KONFIGURASI ASLI DARI FIREBASE CONSOLE ANDA
// JIKA ANDA MENGGUNAKANNYA SECARA LOKAL.
// SAAT DI LINGKUNGAN CANVAS, VARIABEL GLOBAL __firebase_config AKAN DIGUNAKAN.
// ====================================================================
const localFirebaseConfig = {
    // --- KONFIGURASI FIREBASE ANDA TELAH DITEMPELKAN DI SINI ---
    apiKey: "AIzaSyDQ9pJ6IbxROssmwwTdwRbs79YCmsEHqUk",
    authDomain: "coffee-spark-sample-app-39379.firebaseapp.com",
    projectId: "coffee-spark-sample-app-39379",
    storageBucket: "coffee-spark-sample-app-39379.firebasestorage.app",
    messagingSenderId: "565497109927",
    appId: "1:565497109927:web:fb0deafedc1c756ddd6a82"
    // --------------------------------------------------
};

// Pastikan variabel global __app_id, __firebase_config, dan __initial_auth_token tersedia
// Gunakan konfigurasi lokal jika variabel global tidak didefinisikan (misal: saat development lokal)
const appId = typeof window.__app_id !== 'undefined' ? window.__app_id : 'local-app-id'; // Fallback untuk development lokal
const firebaseConfig = typeof window.__firebase_config !== 'undefined' ? JSON.parse(window.__firebase_config) : localFirebaseConfig;
const initialAuthToken = typeof window.__initial_auth_token !== 'undefined' ? window.__initial_auth_token : null; // Fallback untuk development lokal

// Inisialisasi Firebase secara global (di luar komponen)
let appInstance;
let dbInstance;
let authInstance;
let firebaseInitialized = false;

// Hanya inisialisasi jika firebaseConfig tidak kosong
if (Object.keys(firebaseConfig).length > 0) {
    try {
        appInstance = initializeApp(firebaseConfig);
        dbInstance = getFirestore(appInstance);
        authInstance = getAuth(appInstance);
        firebaseInitialized = true;
        console.log("Firebase berhasil diinisialisasi di luar komponen.");
    } catch (error) {
        console.error("Error saat inisialisasi Firebase di luar komponen:", error);
        appInstance = null;
        dbInstance = null;
        authInstance = null;
        firebaseInitialized = false;
    }
} else {
    console.warn("Firebase config is empty. Firebase will not be initialized.");
}


// Komponen utama aplikasi
const App = () => {
    // State untuk mengelola tampilan aplikasi (buat nota, daftar nota, laporan)
    const [activeView, setActiveView] = useState('create'); // 'create', 'list', 'report'
    // State untuk data nota baru
    const [newNote, setNewNote] = useState({
        // Data Pelanggan
        customerName: '',
        customerAddress: '',
        customerPhone: '',
        // Data Perangkat & Servis
        merkModelPerangkat: '',
        nomorSeriPerangkat: '',
        deskripsiKerusakan: '',
        items: [{ namaItem: '', hargaSatuan: 0, jumlah: 1, jenisItem: 'Servis' }],
        // Data Pembayaran
        metodePembayaran: 'Tunai',
        paymentStatus: 'Belum Lunas', // Default status pembayaran
        catatanTambahan: 'Garansi service 1 bulan',
    });
    // State untuk menyimpan daftar nota dari Firestore
    const [notes, setNotes] = useState([]);
    // State untuk informasi autentikasi pengguna
    const [userId, setUserId] = useState(null);
    const [isAuthReady, setIsAuthReady] = useState(false);
    const [authMessage, setAuthMessage] = useState('Memuat autentikasi...'); // Pesan status autentikasi
    // State untuk pesan notifikasi umum
    const [message, setMessage] = useState('');
    const [messageType, setMessageType] = useState(''); // 'success', 'error', 'info'
    // State untuk tanggal filter laporan
    const [reportStartDate, setReportStartDate] = useState('');
    const [reportEndDate, setReportEndDate] = useState('');
    // State untuk nota yang sedang dilihat/dicetak
    const [selectedNote, setSelectedNote] = useState(null);
    // State untuk nota yang sedang diedit
    const [editingNote, setEditingNote] = useState(null);
    // State untuk modal konfirmasi hapus
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [noteToDeleteId, setNoteToDeleteId] = useState(null);
    // Ref untuk modal cetak
    const printModalRef = useRef(null);

    // Fungsi untuk menampilkan pesan notifikasi
    const showMessage = (msg, type) => {
        setMessage(msg);
        setMessageType(type);
        setTimeout(() => {
            setMessage('');
            setMessageType('');
        }, 3000); // Pesan hilang setelah 3 detik
    };

    // useEffect untuk inisialisasi Firebase dan autentikasi
    useEffect(() => {
        const setupFirebaseAuth = async () => {
            if (!firebaseInitialized || !authInstance || !dbInstance) {
                setAuthMessage('Firebase tidak dapat diinisialisasi. Periksa konfigurasi atau koneksi internet Anda.');
                setIsAuthReady(false);
                return;
            }

            try {
                if (initialAuthToken) {
                    await signInWithCustomToken(authInstance, initialAuthToken);
                    setAuthMessage('Autentikasi dengan token berhasil.');
                } else {
                    await signInAnonymously(authInstance);
                    setAuthMessage('Autentikasi anonim berhasil.');
                }

                onAuthStateChanged(authInstance, (user) => {
                    if (user) {
                        setUserId(user.uid);
                        setIsAuthReady(true);
                        setAuthMessage(`Autentikasi berhasil. ID Pengguna: ${user.uid}`);
                        console.log("User authenticated:", user.uid); // Log user ID
                    } else {
                        setUserId(null);
                        setIsAuthReady(true);
                        setAuthMessage('Pengguna tidak terautentikasi. Masuk sebagai anonim.');
                        console.log("User not authenticated.");
                    }
                });
            } catch (error) {
                console.error("Error selama autentikasi Firebase:", error);
                setAuthMessage(`Gagal autentikasi: ${error.message}`);
                setIsAuthReady(false); // Autentikasi gagal, tombol tetap dinonaktifkan
            }
        };

        if (!isAuthReady) { // Hanya jalankan sekali saat komponen dimuat
            setupFirebaseAuth();
        }
    }, [isAuthReady]); // Bergantung pada status isAuthReady

    // useEffect untuk mengambil data nota dari Firestore secara real-time
    useEffect(() => {
        if (isAuthReady && userId && dbInstance) {
            console.log(`Attempting to fetch notes for userId: ${userId} from path: artifacts/${appId}/users/${userId}/notas`); // Log path
            const notesCollectionRef = collection(dbInstance, `artifacts/${appId}/users/${userId}/notas`);
            const unsubscribe = onSnapshot(notesCollectionRef, (snapshot) => {
                const fetchedNotes = snapshot.docs.map(doc => {
                    const data = doc.data();
                    return {
                        id: doc.id,
                        ...data,
                        // Normalisasi payment_status untuk tampilan konsisten
                        payment_status: data.payment_status || data.paymentStatus || 'Belum Lunas'
                    };
                });
                console.log("Fetched and normalized notes from Firestore:", fetchedNotes); // Debug log
                fetchedNotes.sort((a, b) => {
                    const numA = parseInt(a.nomor_nota.split('-')[2]);
                    const numB = parseInt(b.nomor_nota.split('-')[2]);
                    return numB - numA;
                });
                setNotes(fetchedNotes);
            }, (error) => {
                console.error("Error mengambil nota:", error);
                showMessage(`Gagal mengambil data nota: ${error.message}. Pastikan aturan keamanan Firestore Anda mengizinkan pembacaan data.`, 'error');
            });

            return () => unsubscribe();
        } else if (isAuthReady && !userId) {
            showMessage('Tidak dapat memuat nota. Pengguna tidak terautentikasi.', 'info');
        }
    }, [isAuthReady, userId, dbInstance]); // Bergantung pada status autentikasi dan instance db

    // Fungsi untuk menghasilkan nomor nota otomatis
    const generateNomorNota = () => {
        const today = new Date();
        const year = today.getFullYear();
        const month = String(today.getMonth() + 1).padStart(2, '0');
        const day = String(today.getDate()).padStart(2, '0');
        const datePrefix = `${year}${month}${day}`;

        const notesToday = notes.filter(note => note.nomor_nota.startsWith(`NT-${datePrefix}`));
        const lastNumber = notesToday.length > 0
        ? Math.max(...notesToday.map(note => parseInt(note.nomor_nota.split('-')[2])))
        : 0;
        const newNumber = String(lastNumber + 1).padStart(3, '0');
        return `NT-${datePrefix}-${newNumber}`;
    };

    // Handler perubahan input form nota
    const handleChange = (e) => {
        const { name, value } = e.target;
        setNewNote(prev => ({ ...prev, [name]: value }));
    };

    // Handler perubahan input item nota (layanan/sparepart)
    const handleItemChange = (index, e) => {
        const { name, value } = e.target;
        const updatedItems = newNote.items.map((item, i) => {
            if (i === index) {
                let updatedItem = { ...item }; // Buat salinan item

                if (name === 'hargaSatuan') {
                    // Hapus semua karakter non-digit kecuali titik (untuk desimal)
                    // Ganti koma dengan titik jika ada (untuk format ID)
                    const cleanedValueForParsing = value.replace(/\./g, '').replace(/,/g, '.');
                    updatedItem[name] = parseFloat(cleanedValueForParsing) || 0; // Simpan sebagai angka
                } else if (name === 'jumlah') {
                    // Hapus semua karakter non-digit
                    const cleanedValueForParsing = value.replace(/[^0-9]/g, '');
                    updatedItem[name] = parseInt(cleanedValueForParsing) || 0; // Simpan sebagai angka
                } else {
                    updatedItem[name] = value; // Untuk field lain seperti namaItem
                }

                // Hitung ulang total untuk item ini berdasarkan nilai numerik yang diperbarui
                updatedItem.totalHargaItem = (parseFloat(updatedItem.hargaSatuan) || 0) * (parseInt(updatedItem.jumlah) || 0);
                return updatedItem; // Kembalikan updatedItem di sini
            }
            return item;
        });
        setNewNote(prev => ({ ...prev, items: updatedItems }));
    };

    // Tambah baris item baru
    const handleAddItem = () => {
        setNewNote(prev => ({
            ...prev,
            items: [...prev.items, { namaItem: '', hargaSatuan: 0, jumlah: 1, jenisItem: 'Servis' }]
        }));
    };

    // Hapus baris item
    const handleRemoveItem = (index) => {
        setNewNote(prev => ({
            ...prev,
            items: prev.items.filter((_, i) => i !== index)
        }));
    };

    // Hitung total biaya keseluruhan
    const calculateGrandTotal = () => {
        const sum = newNote.items.reduce((acc, item) => {
            const itemTotal = item.totalHargaItem || 0;
            console.log(`Item: ${item.namaItem}, Harga: ${item.hargaSatuan}, Jumlah: ${item.jumlah}, Total Item: ${itemTotal}`);
            return acc + itemTotal;
        }, 0);
        console.log('Final Grand Total:', sum);
        return sum;
    };

    // Handler submit form nota (untuk simpan dan update)
    const handleSubmitNote = async (e) => {
        e.preventDefault();
        // Pastikan Firebase dan user ID siap sebelum menyimpan
        if (!isAuthReady || !userId || !dbInstance) {
            showMessage('Autentikasi diperlukan atau Firebase belum siap. Mohon tunggu.', 'error');
            return;
        }

        const grandTotal = calculateGrandTotal();
        const nomorNota = editingNote ? editingNote.nomor_nota : generateNomorNota();
        const tanggalNota = new Date().toISOString().split('T')[0]; // Format YYYY-MM-DD

        const noteToSave = {
            nomor_nota: nomorNota,
            tanggal_nota: tanggalNota,
            // Data Pelanggan (menggunakan snake_case untuk konsistensi penyimpanan)
            customer_name: newNote.customerName,
            customer_address: newNote.customerAddress,
            customer_phone: newNote.customerPhone,
            // Data Perangkat & Servis (menggunakan snake_case untuk konsistensi penyimpanan)
            merk_model_perangkat: newNote.merkModelPerangkat,
            nomor_seri_perangkat: newNote.nomorSeriPerangkat,
            deskripsi_kerusakan: newNote.deskripsiKerusakan,
            total_biaya: grandTotal,
            // Data Pembayaran (menggunakan snake_case untuk konsistensi penyimpanan)
            metode_pembayaran: newNote.metodePembayaran,
            payment_status: newNote.paymentStatus,
            catatan_tambahan: newNote.catatanTambahan,
            items: newNote.items.map(item => ({
                nama_item: item.namaItem,
                harga_satuan: parseFloat(item.hargaSatuan) || 0, // Pastikan angka saat menyimpan
                                              jumlah: parseInt(item.jumlah) || 0, // Pastikan angka saat menyimpan
                                              total_harga_item: (parseFloat(item.hargaSatuan) || 0) * (parseInt(item.jumlah) || 0), // Hitung ulang untuk menyimpan
                                              jenis_item: item.jenisItem,
            })),
            ...(editingNote ? {} : { createdAt: new Date() }), // createdAt hanya diatur saat membuat nota baru
        };

        try {
            console.log("Saving note with userId:", userId, "to path:", `artifacts/${appId}/users/${userId}/notas`); // Log path
            console.log("Note data to save:", noteToSave); // Log data yang akan disimpan
            const notesCollectionRef = collection(dbInstance, `artifacts/${appId}/users/${userId}/notas`);
            if (editingNote) {
                const noteDocRef = doc(notesCollectionRef, editingNote.id);
                await updateDoc(noteDocRef, noteToSave);
                showMessage('Nota berhasil diperbarui!', 'success');
            } else {
                await addDoc(notesCollectionRef, noteToSave);
                showMessage('Nota berhasil disimpan!', 'success');
            }
            // Reset form setelah simpan/update
            setNewNote({
                customerName: '', customerAddress: '', customerPhone: '',
                merkModelPerangkat: '', nomorSeriPerangkat: '', deskripsiKerusakan: '',
                metodePembayaran: 'Tunai', paymentStatus: 'Belum Lunas', catatanTambahan: 'Garansi service 1 bulan',
                items: [{ namaItem: '', hargaSatuan: 0, jumlah: 1, jenisItem: 'Servis' }],
            });
            setEditingNote(null); // Hapus status editing
            setActiveView('list'); // Pindah ke daftar nota setelah simpan/perbarui
        } catch (error) {
            console.error("Error menyimpan/memperbarui nota:", error); // Log error ke konsol
            showMessage(`Gagal menyimpan/memperbarui nota: ${error.message}. Periksa konsol browser untuk detail.`, 'error');
        }
    };

    // Fungsi untuk mengedit nota
    const handleEditNote = (note) => {
        setEditingNote(note); // Simpan nota yang sedang diedit
        setNewNote({ // Isi form dengan data nota yang akan diedit
            customerName: note.customer_name || '', // Menggunakan snake_case
            customerAddress: note.customer_address || '', // Menggunakan snake_case
            customerPhone: note.customer_phone || '', // Menggunakan snake_case
            merkModelPerangkat: note.merk_model_perangkat || '', // Menggunakan snake_case
            nomorSeriPerangkat: note.nomor_seri_perangkat || '', // Menggunakan snake_case
            deskripsiKerusakan: note.deskripsi_kerusakan || '', // Menggunakan snake_case
            metodePembayaran: note.metode_pembayaran || 'Tunai', // Menggunakan snake_case
            paymentStatus: note.payment_status || 'Belum Lunas', // Menggunakan snake_case, fallback ke 'Belum Lunas'
            catatanTambahan: note.catatan_tambahan || 'Garansi service 1 bulan', // Menggunakan snake_case
            items: note.items.map(item => ({
                namaItem: item.nama_item,
                // Pastikan nilai dari Firestore di-parse sebagai angka saat dimuat ke form
                hargaSatuan: parseFloat(String(item.harga_satuan || '0').replace(/\./g, '').replace(/,/g, '.')) || 0,
                                           jumlah: parseInt(String(item.jumlah || '0').replace(/\./g, '').replace(/,/g, '.')) || 0,
                                           jenisItem: item.jenis_item || 'Servis',
                                           // Hitung ulang totalHargaItem saat dimuat untuk memastikan kebenaran
                                           totalHargaItem: (parseFloat(String(item.harga_satuan || '0').replace(/\./g, '').replace(/,/g, '.')) || 0) * (parseInt(String(item.jumlah || '0').replace(/\./g, '').replace(/,/g, '.')) || 0)
            })) || [{ namaItem: '', hargaSatuan: 0, jumlah: 1, jenisItem: 'Servis' }],
        });
        setActiveView('create'); // Pindah ke tampilan buat/edit nota
    };

    // Fungsi untuk menghapus nota
    const handleDeleteNote = (id) => {
        setNoteToDeleteId(id);
        setShowConfirmModal(true);
    };

    const confirmDelete = async () => {
        if (!userId || !dbInstance || !noteToDeleteId) {
            showMessage('Tidak dapat menghapus nota. Autentikasi atau ID nota tidak valid.', 'error');
            return;
        }
        try {
            const noteDocRef = doc(dbInstance, `artifacts/${appId}/users/${userId}/notas`, noteToDeleteId);
            await deleteDoc(noteDocRef);
            showMessage('Nota berhasil dihapus!', 'success');
        } catch (error) {
            console.error("Error menghapus nota:", error);
            showMessage(`Gagal menghapus nota: ${error.message}`, 'error');
        } finally {
            setShowConfirmModal(false);
            setNoteToDeleteId(null);
        }
    };

    const cancelDelete = () => {
        setShowConfirmModal(false);
        setNoteToDeleteId(null);
    };

    // Fungsi untuk menampilkan modal cetak
    const handlePrintNote = (note) => {
        setSelectedNote(note);
        if (printModalRef.current) {
            printModalRef.current.style.display = 'flex';
        }
    };

    // Fungsi untuk menutup modal cetak
    const handleClosePrintModal = () => {
        setSelectedNote(null);
        if (printModalRef.current) {
            printModalRef.current.style.display = 'none';
        }
    };

    // Fungsi untuk menghasilkan PDF menggunakan html2pdf.js
    const generatePdf = () => {
        if (!selectedNote) return;

        const element = document.getElementById('print-area');
        const opt = {
            margin: 0.5,
            filename: `Nota_TeknoGuard_${selectedNote.nomor_nota}.pdf`,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: { scale: 2, logging: true, dpi: 192, letterRendering: true },
            jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' }
        };

        // Menggunakan window.html2pdf() karena diimpor via CDN
        if (typeof window.html2pdf !== 'undefined') {
            window.html2pdf().set(opt).from(element).save();
            showMessage('PDF berhasil diunduh!', 'success');
        } else {
            showMessage('html2pdf.js belum dimuat. Coba muat ulang halaman.', 'error');
            console.error('html2pdf.js library not found.');
        }
        handleClosePrintModal(); // Tutup modal setelah mengunduh
    };

    // Filter nota untuk laporan
    const filteredNotesForReport = notes.filter(note => {
        const noteDate = new Date(note.tanggal_nota);
        const start = reportStartDate ? new Date(reportStartDate) : null;
        const end = reportEndDate ? new Date(reportEndDate) : null;

        if (start && noteDate < start) return false;
        if (end) {
            const endDateAdjusted = new Date(end);
            endDateAdjusted.setHours(23, 59, 59, 999);
            if (noteDate > endDateAdjusted) return false;
        }
        return true;
    });

    // Hitung total pendapatan untuk laporan
    const calculateReportTotal = () => {
        return filteredNotesForReport.reduce((sum, note) => sum + (note.total_biaya || 0), 0);
    };

    return (
        <div className="min-h-screen bg-gray-100 font-sans antialiased text-gray-800 p-4 sm:p-6 lg:p-8 rounded-lg shadow-inner">
        {/* Gaya dasar untuk modal cetak, dll. */}
        <style>
        {`
            body {
                font-family: 'Inter', sans-serif;
            }
            .print-modal {
                display: none;
                position: fixed;
                z-index: 1000;
                left: 0;
                top: 0;
                width: 100%;
                height: 100%;
                overflow: auto;
                background-color: rgb(0,0,0);
                background-color: rgba(0,0,0,0.4);
                justify-content: center;
                align-items: center;
            }
            .print-modal-content {
                background-color: #fefefe;
                margin: auto;
                padding: 20px;
                border: 1px solid #888;
                width: 90%;
                max-width: 800px;
                box-shadow: 0 4px 6px rgba(0,0,0,0.1);
                border-radius: 0.5rem;
                position: relative;
            }
            .close-button {
                color: #aaa;
                float: right;
                font-size: 28px;
                font-weight: bold;
            }
            .close-button:hover,
            .close-button:focus {
                color: black;
                text-decoration: none;
                cursor: pointer;
            }
            @media print {
                body > *:not(#print-area) {
                    display: none !important;
                }
                #print-area {
                display: block !important;
                position: absolute;
                left: 0;
                top: 0;
                width: 100%;
                height: 100%;
                margin: 0;
                padding: 0;
                }
                .print-modal-content {
                    box-shadow: none;
                    border: none;
                    width: 100%;
                    max-width: 100%;
                }
            }
            .confirm-modal {
                display: flex;
                position: fixed;
                z-index: 1001; /* Lebih tinggi dari print-modal */
                left: 0;
                top: 0;
                width: 100%;
                height: 100%;
                background-color: rgba(0,0,0,0.6);
                justify-content: center;
                align-items: center;
            }
            .confirm-modal-content {
                background-color: #fefefe;
                padding: 30px;
                border-radius: 0.5rem;
                box-shadow: 0 4px 6px rgba(0,0,0,0.1);
                text-align: center;
                max-width: 400px;
            }
            `}
            </style>

            {/* Header */}
            <header className="bg-white shadow-md rounded-lg p-4 mb-6">
            <div className="flex items-center justify-center sm:justify-start space-x-4">
            {/* Logo */}
            <img
            src="/logo.jpg" // URL logo Anda sekarang menggunakan jalur relatif
            alt="TeknoGuard Logo"
            className="h-16 w-16 object-contain rounded-md" // Sesuaikan ukuran logo
            onError={(e) => { e.target.onerror = null; e.target.src="https://placehold.co/64x64/cccccc/333333?text=Logo"; }} // Fallback jika gambar tidak ditemukan
            />
            <div>
            <h1 className="text-3xl font-bold text-blue-700">TeknoGuard</h1>
            <p className="text-gray-600 text-sm">Jl. Raya Jambangan No. 70</p>
            <p className="text-gray-600 text-sm">Telp: 087756289194</p>
            </div>
            </div>
            </header>

            {/* Tampilan Status Autentikasi */}
            <div className={`p-3 mb-4 rounded-md text-center text-sm ${isAuthReady && userId ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800'}`}>
            Status Autentikasi: {authMessage}
            {isAuthReady && userId && (
                <span className="block mt-1">ID Pengguna Anda: <span className="font-semibold break-all">{userId}</span></span>
            )}
            </div>

            {/* Tampilan Pesan Notifikasi Umum */}
            {message && (
                <div className={`p-3 mb-4 rounded-md text-center ${messageType === 'success' ? 'bg-green-100 text-green-800' : messageType === 'error' ? 'bg-red-100 text-red-800' : 'bg-blue-100 text-blue-800'}`}>
                {message}
                </div>
            )}

            {/* Navigasi */}
            <nav className="bg-white shadow-md rounded-lg p-3 mb-6 flex justify-center space-x-4">
            <button
            onClick={() => { setActiveView('create'); setEditingNote(null); setNewNote({customerName: '', customerAddress: '', customerPhone: '', merkModelPerangkat: '', nomorSeriPerangkat: '', deskripsiKerusakan: '', metodePembayaran: 'Tunai', paymentStatus: 'Belum Lunas', catatanTambahan: 'Garansi service 1 bulan', items: [{ namaItem: '', hargaSatuan: 0, jumlah: 1, jenisItem: 'Servis' }]}); }}
            className={`px-4 py-2 rounded-md font-medium transition-colors duration-200 ${activeView === 'create' ? 'bg-blue-600 text-white shadow-lg' : 'bg-gray-200 text-gray-700 hover:bg-blue-100'}`}
            >
            Buat Nota Baru
            </button>
            <button
            onClick={() => setActiveView('list')}
            className={`px-4 py-2 rounded-md font-medium transition-colors duration-200 ${activeView === 'list' ? 'bg-blue-600 text-white shadow-lg' : 'bg-gray-200 text-gray-700 hover:bg-blue-100'}`}
            >
            Daftar Nota
            </button>
            <button
            onClick={() => setActiveView('report')}
            className={`px-4 py-2 rounded-md font-medium transition-colors duration-200 ${activeView === 'report' ? 'bg-blue-600 text-white shadow-lg' : 'bg-gray-200 text-gray-700 hover:bg-blue-100'}`}
            >
            Laporan Sederhana
            </button>
            </nav>

            {/* Area Konten Utama */}
            <main className="bg-white shadow-md rounded-lg p-6">
            {activeView === 'create' && (
                <section>
                <h2 className="text-2xl font-semibold mb-4 text-blue-600">{editingNote ? 'Edit Nota Servis' : 'Buat Nota Servis Baru'}</h2>
                <form onSubmit={handleSubmitNote} className="space-y-4">
                {/* Informasi Pelanggan */}
                <h3 className="text-xl font-semibold mt-6 mb-3 text-blue-600">Informasi Pelanggan</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                <label htmlFor="customerName" className="block text-sm font-medium text-gray-700">Nama Pelanggan</label>
                <input
                type="text"
                id="customerName"
                name="customerName"
                value={newNote.customerName}
                onChange={handleChange}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="Nama Lengkap Pelanggan"
                required
                />
                </div>
                <div>
                <label htmlFor="customerPhone" className="block text-sm font-medium text-gray-700">No. HP/WA</label>
                <input
                type="tel"
                id="customerPhone"
                name="customerPhone"
                value={newNote.customerPhone}
                onChange={handleChange}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="Contoh: 081234567890"
                required
                />
                </div>
                <div className="md:col-span-2">
                <label htmlFor="customerAddress" className="block text-sm font-medium text-gray-700">Alamat Pelanggan</label>
                <textarea
                id="customerAddress"
                name="customerAddress"
                rows="2"
                value={newNote.customerAddress}
                onChange={handleChange}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="Alamat Lengkap Pelanggan"
                required
                ></textarea>
                </div>
                </div>

                {/* Informasi Perangkat */}
                <h3 className="text-xl font-semibold mt-6 mb-3 text-blue-600">Informasi Perangkat</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                <label htmlFor="merkModelPerangkat" className="block text-sm font-medium text-gray-700">Merk/Model Perangkat</label>
                <input
                type="text"
                id="merkModelPerangkat"
                name="merkModelPerangkat"
                value={newNote.merkModelPerangkat}
                onChange={handleChange}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="Contoh: Asus ROG Strix G15"
                required
                />
                </div>
                <div>
                <label htmlFor="nomorSeriPerangkat" className="block text-sm font-medium text-gray-700">Nomor Seri Perangkat</label>
                <input
                type="text"
                id="nomorSeriPerangkat"
                name="nomorSeriPerangkat"
                value={newNote.nomorSeriPerangkat}
                onChange={handleChange}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="Contoh: K123ABC456"
                required
                />
                </div>
                </div>
                <div>
                <label htmlFor="deskripsiKerusakan" className="block text-sm font-medium text-gray-700">Deskripsi Kerusakan/Masalah</label>
                <textarea
                id="deskripsiKerusakan"
                name="deskripsiKerusakan"
                rows="3"
                value={newNote.deskripsiKerusakan}
                onChange={handleChange}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="Contoh: Laptop mati total, tidak bisa charging"
                required
                ></textarea>
                </div>

                {/* Daftar Item Servis/Sparepart */}
                <h3 className="text-xl font-semibold mt-6 mb-3 text-blue-600">Daftar Pekerjaan / Sparepart</h3>
                <div className="space-y-3">
                {newNote.items.map((item, index) => (
                    <div key={index} className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end p-3 border border-gray-200 rounded-md bg-gray-50">
                    <div className="sm:col-span-2">
                    <label htmlFor={`namaItem-${index}`} className="block text-xs font-medium text-gray-600">Nama Item</label>
                    <input
                    type="text"
                    id={`namaItem-${index}`}
                    name="namaItem"
                    value={item.namaItem}
                    onChange={(e) => handleItemChange(index, e)}
                    className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 text-sm"
                    placeholder="Contoh: Instal Ulang OS / RAM 8GB"
                    required
                    />
                    </div>
                    <div>
                    <label htmlFor={`jenisItem-${index}`} className="block text-xs font-medium text-gray-600">Jenis</label>
                    <select
                    id={`jenisItem-${index}`}
                    name="jenisItem"
                    value={item.jenisItem}
                    onChange={(e) => handleItemChange(index, e)}
                    className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 text-sm"
                    >
                    <option value="Servis">Servis</option>
                    <option value="Sparepart">Sparepart</option>
                    </select>
                    </div>
                    <div>
                    <label htmlFor={`hargaSatuan-${index}`} className="block text-xs font-medium text-gray-600">Harga Satuan</label>
                    <input
                    type="number" // Tetap type="number" untuk input numerik
                    id={`hargaSatuan-${index}`}
                    name="hargaSatuan"
                    value={item.hargaSatuan} // Nilai langsung dari state (sudah angka)
                onChange={(e) => handleItemChange(index, e)}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 text-sm"
                min="0"
                required
                />
                </div>
                <div>
                <label htmlFor={`jumlah-${index}`} className="block text-xs font-medium text-gray-600">Jumlah</label>
                <input
                type="number" // Tetap type="number"
                id={`jumlah-${index}`}
                name="jumlah"
                value={item.jumlah} // Nilai langsung dari state (sudah angka)
                onChange={(e) => handleItemChange(index, e)}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 text-sm"
                min="1"
                required
                />
                </div>
                <div className="sm:col-span-1 flex justify-end">
                <button
                type="button"
                onClick={() => handleRemoveItem(index)}
                className="p-2 bg-red-500 text-white rounded-md hover:bg-red-600 transition-colors duration-200 text-sm"
                >
                Hapus
                </button>
                </div>
                </div>
                ))}
                </div>
                <button
                type="button"
                onClick={handleAddItem}
                className="px-4 py-2 bg-green-500 text-white rounded-md hover:bg-green-600 transition-colors duration-200 font-medium"
                >
                Tambah Item
                </button>

                {/* Total Biaya */}
                <div className="mt-6 p-4 bg-blue-50 rounded-md text-right">
                <p className="text-lg font-semibold text-blue-700">Total Biaya Keseluruhan: Rp {calculateGrandTotal().toLocaleString('id-ID')}</p>
                </div>

                {/* Metode Pembayaran & Catatan */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                <div>
                <label htmlFor="metodePembayaran" className="block text-sm font-medium text-gray-700">Metode Pembayaran</label>
                <select
                id="metodePembayaran"
                name="metodePembayaran"
                value={newNote.metodePembayaran}
                onChange={handleChange}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 focus:ring-blue-500 focus:border-blue-500"
                >
                <option value="Tunai">Tunai</option>
                <option value="Transfer">Transfer</option>
                </select>
                </div>
                <div>
                <label htmlFor="paymentStatus" className="block text-sm font-medium text-gray-700">Status Pembayaran</label>
                <select
                id="paymentStatus"
                name="paymentStatus"
                value={newNote.paymentStatus}
                onChange={handleChange}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 focus:ring-blue-500 focus:border-blue-500"
                >
                <option value="Belum Lunas">Belum Lunas</option>
                <option value="Lunas">Lunas</option>
                </select>
                </div>
                <div className="md:col-span-2">
                <label htmlFor="catatanTambahan" className="block text-sm font-medium text-gray-700">Catatan Tambahan</label>
                <textarea
                id="catatanTambahan"
                name="catatanTambahan"
                rows="2"
                value={newNote.catatanTambahan}
                onChange={handleChange}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 focus:ring-blue-500 focus:border-blue-500"
                ></textarea>
                </div>
                </div>

                {/* Tombol Submit */}
                <div className="pt-4">
                <button
                type="submit"
                disabled={!isAuthReady || !userId} // Dinonaktifkan jika autentikasi belum siap
                className={`w-full py-3 font-bold rounded-md shadow-lg ${!isAuthReady || !userId ? 'bg-gray-400 cursor-not-allowed' : 'bg-blue-600 text-white hover:bg-blue-700 transition-colors duration-200'}`}
                >
                {editingNote ? 'Perbarui Nota' : 'Simpan Nota'}
                </button>
                {editingNote && (
                    <button
                    type="button"
                    onClick={() => {
                        setEditingNote(null);
                        setNewNote({ // Reset form ke status nota baru default
                            customerName: '', customerAddress: '', customerPhone: '',
                            merkModelPerangkat: '', nomorSeriPerangkat: '', deskripsiKerusakan: '',
                            metodePembayaran: 'Tunai', paymentStatus: 'Belum Lunas', catatanTambahan: 'Garansi service 1 bulan',
                            items: [{ namaItem: '', hargaSatuan: 0, jumlah: 1, jenisItem: 'Servis' }],
                        });
                        setActiveView('list');
                    }}
                    className="w-full py-3 bg-gray-500 text-white font-bold rounded-md hover:bg-gray-600 transition-colors duration-200 shadow-lg mt-2"
                    >
                    Batal Edit
                    </button>
                )}
                </div>
                </form>
                </section>
            )}

            {activeView === 'list' && (
                <section>
                <h2 className="text-2xl font-semibold mb-4 text-blue-600">Daftar Nota</h2>
                {notes.length === 0 ? (
                    <p className="text-gray-600 text-center py-8">Belum ada nota yang tersimpan.</p>
                ) : (
                    <div className="overflow-x-auto">
                    <table className="min-w-full bg-white border border-gray-200 rounded-md">
                    <thead>
                    <tr className="bg-gray-100 text-left text-sm font-medium text-gray-700">
                    <th className="py-3 px-4 border-b">No. Nota</th>
                    <th className="py-3 px-4 border-b">Tanggal</th>
                    <th className="py-3 px-4 border-b">Pelanggan</th> {/* Kolom baru */}
                    <th className="py-3 px-4 border-b">Perangkat</th>
                    <th className="py-3 px-4 border-b">Total Biaya</th>
                    <th className="py-3 px-4 border-b">Status</th> {/* Kolom baru */}
                    <th className="py-3 px-4 border-b">Aksi</th>
                    </tr>
                    </thead>
                    <tbody>
                    {notes.map((note) => (
                        <tr key={note.id} className="hover:bg-gray-50 transition-colors duration-150">
                        <td className="py-3 px-4 border-b text-sm">{note.nomor_nota}</td>
                        <td className="py-3 px-4 border-b text-sm">{note.tanggal_nota}</td>
                        <td className="py-3 px-4 border-b text-sm">{note.customer_name || '-'}</td> {/* Tampilkan nama pelanggan */}
                        <td className="py-3 px-4 border-b text-sm">{note.merk_model_perangkat}</td>
                        <td className="py-3 px-4 border-b text-sm">Rp {note.total_biaya ? note.total_biaya.toLocaleString('id-ID') : '0'}</td>
                        <td className="py-3 px-4 border-b text-sm">
                        <span className={`px-2 py-1 rounded-full text-xs font-semibold ${note.payment_status === 'Lunas' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                        {note.payment_status || 'Belum Lunas'}
                        </span>
                        </td>
                        <td className="py-3 px-4 border-b text-sm flex space-x-2">
                        <button
                        onClick={() => handleEditNote(note)}
                        className="px-3 py-1 bg-yellow-500 text-white rounded-md hover:bg-yellow-600 transition-colors duration-200 text-xs"
                        >
                        Edit
                        </button>
                        <button
                        onClick={() => handlePrintNote(note)}
                        className="px-3 py-1 bg-blue-500 text-white rounded-md hover:bg-blue-600 transition-colors duration-200 text-xs"
                        >
                        Lihat/Download PDF
                        </button>
                        <button
                        onClick={() => handleDeleteNote(note.id)}
                        className="px-3 py-1 bg-red-500 text-white rounded-md hover:bg-red-600 transition-colors duration-200 text-xs"
                        >
                        Hapus
                        </button>
                        </td>
                        </tr>
                    ))}
                    </tbody>
                    </table>
                    </div>
                )}
                </section>
            )}

            {activeView === 'report' && (
                <section>
                <h2 className="text-2xl font-semibold mb-4 text-blue-600">Laporan Sederhana</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                <div>
                <label htmlFor="reportStartDate" className="block text-sm font-medium text-gray-700">Dari Tanggal</label>
                <input
                type="date"
                id="reportStartDate"
                value={reportStartDate}
                onChange={(e) => setReportStartDate(e.target.value)}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 focus:ring-blue-500 focus:border-blue-500"
                />
                </div>
                <div>
                <label htmlFor="reportEndDate" className="block text-sm font-medium text-gray-700">Sampai Tanggal</label>
                <input
                type="date"
                id="reportEndDate"
                value={reportEndDate}
                onChange={(e) => setReportEndDate(e.target.value)}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 focus:ring-blue-500 focus:border-blue-500"
                />
                </div>
                </div>

                {filteredNotesForReport.length === 0 ? (
                    <p className="text-gray-600 text-center py-8">Tidak ada nota dalam rentang tanggal ini.</p>
                ) : (
                    <div className="overflow-x-auto mb-6">
                    <table className="min-w-full bg-white border border-gray-200 rounded-md">
                    <thead>
                    <tr className="bg-gray-100 text-left text-sm font-medium text-gray-700">
                    <th className="py-3 px-4 border-b">No. Nota</th>
                    <th className="py-3 px-4 border-b">Tanggal</th>
                    <th className="py-3 px-4 border-b">Perangkat</th>
                    <th className="py-3 px-4 border-b">Total Biaya</th>
                    </tr>
                    </thead>
                    <tbody>
                    {filteredNotesForReport.map((note) => (
                        <tr key={note.id} className="hover:bg-gray-50 transition-colors duration-150">
                        <td className="py-3 px-4 border-b text-sm">{note.nomor_nota}</td>
                        <td className="py-3 px-4 border-b text-sm">{note.tanggal_nota}</td>
                        <td className="py-3 px-4 border-b text-sm">{note.merk_model_perangkat}</td>
                        <td className="py-3 px-4 border-b text-sm">Rp {note.total_biaya ? note.total_biaya.toLocaleString('id-ID') : '0'}</td>
                        </tr>
                    ))}
                    </tbody>
                    </table>
                    </div>
                )}
                <div className="mt-6 p-4 bg-blue-50 rounded-md text-right">
                <p className="text-xl font-bold text-blue-800">Total Pendapatan: Rp {calculateReportTotal().toLocaleString('id-ID')}</p>
                </div>
                </section>
            )}
            </main>

            {/* Modal Cetak */}
            {selectedNote && (
                <div ref={printModalRef} className="print-modal flex">
                <div className="print-modal-content">
                <span className="close-button" onClick={handleClosePrintModal}>&times;</span>
                <div id="print-area" className="p-6">
                {/* Header modal cetak */}
                <div className="flex items-center justify-start space-x-4 mb-6">
                {/* Logo */}
                <img
                src="/logo.jpg" // URL logo Anda sekarang menggunakan jalur relatif
                alt="TeknoGuard Logo"
                className="h-16 w-16 object-contain rounded-md" // Sesuaikan ukuran logo
                onError={(e) => { e.target.onerror = null; e.target.src="https://placehold.co/64x64/cccccc/333333?text=Logo"; }} // Fallback jika gambar tidak ditemukan
                />
                <div>
                <h1 className="text-3xl font-bold text-blue-700">TeknoGuard</h1>
                <p className="text-gray-600 text-sm">Jl. Raya Jambangan No. 70</p>
                <p className="text-gray-600 text-sm">Telp: 087756289194</p>
                </div>
                </div>

                <div className="border-b-2 border-gray-300 pb-4 mb-4">
                <div className="grid grid-cols-2 gap-2 text-sm">
                <div>
                <p><strong>No. Nota:</strong> {selectedNote.nomor_nota}</p>
                <p><strong>Tanggal Nota:</strong> {selectedNote.tanggal_nota}</p>
                </div>
                <div>
                <p><strong>Pelanggan:</strong> {selectedNote.customer_name || '-'}</p>
                <p><strong>No. HP/WA:</strong> {selectedNote.customer_phone || '-'}</p>
                <p><strong>Alamat:</strong> {selectedNote.customer_address || '-'}</p>
                </div>
                </div>
                </div>

                <div className="mb-6">
                <h3 className="text-lg font-semibold mb-2">Detail Perangkat</h3>
                <div className="grid grid-cols-2 gap-2 text-sm">
                <p><strong>Merk/Model:</strong> {selectedNote.merk_model_perangkat}</p>
                <p><strong>Nomor Seri:</strong> {selectedNote.nomor_seri_perangkat}</p>
                </div>
                <p className="text-sm mt-2"><strong>Deskripsi Kerusakan:</strong> {selectedNote.deskripsi_kerusakan}</p>
                </div>

                <div className="mb-6">
                <h3 className="text-lg font-semibold mb-2">Daftar Pekerjaan / Sparepart</h3>
                <table className="min-w-full border-collapse">
                <thead>
                <tr className="bg-gray-100 text-left text-sm font-medium text-gray-700">
                <th className="py-2 px-3 border-b">Item</th>
                <th className="py-2 px-3 border-b text-right">Harga Satuan</th>
                <th className="py-2 px-3 border-b text-center">Jumlah</th>
                <th className="py-2 px-3 border-b text-right">Total</th>
                </tr>
                </thead>
                <tbody>
                {selectedNote.items && selectedNote.items.map((item, index) => (
                    <tr key={index} className="text-sm">
                    <td className="py-2 px-3 border-b">{item.nama_item} ({item.jenis_item})</td>
                    <td className="py-2 px-3 border-b text-right">Rp {item.harga_satuan ? item.harga_satuan.toLocaleString('id-ID') : '0'}</td>
                    <td className="py-2 px-3 border-b text-center">{item.jumlah}</td>
                    <td className="py-2 px-3 border-b text-right">Rp {item.total_harga_item ? item.total_harga_item.toLocaleString('id-ID') : '0'}</td>
                    </tr>
                ))}
                </tbody>
                </table>
                </div>

                <div className="text-right mb-6">
                <p className="text-lg font-bold text-blue-800">Total Biaya: Rp {selectedNote.total_biaya ? selectedNote.total_biaya.toLocaleString('id-ID') : '0'}</p>
                <p className="text-sm">Metode Pembayaran: {selectedNote.metode_pembayaran}</p>
                <p className={`text-sm font-bold ${selectedNote.payment_status === 'Lunas' ? 'text-green-600' : 'text-red-600'}`}>
                Status: {selectedNote.payment_status || 'Belum Lunas'}
                </p>
                {selectedNote.metode_pembayaran === 'Transfer' && (
                    <div className="text-xs mt-2">
                    <p>Transfer ke Rekening:</p>
                    <p>Bank: BCA</p>
                    <p>No. Rek: 1234567890</p>
                    <p>A.N: TeknoGuard</p>
                    </div>
                )}
                </div>

                <div className="text-sm text-gray-700 border-t-2 border-gray-300 pt-4">
                <p><strong>Catatan:</strong> {selectedNote.catatan_tambahan}</p>
                <div className="grid grid-cols-2 mt-8">
                <div className="text-center">
                <p>Pelanggan,</p>
                <br/><br/>
                <p>____________________</p>
                </div>
                <div className="text-center">
                <p>Teknisi,</p>
                <br/><br/>
                <p>____________________</p>
                </div>
                </div>
                <p className="mt-4 text-center">Terima kasih atas kepercayaan Anda!</p>
                </div>
                </div>
                <div className="mt-4 flex justify-center gap-4">
                <button
                onClick={generatePdf} // Menggunakan fungsi generatePdf
                className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors duration-200 font-medium shadow-md"
                >
                Download PDF
                </button>
                <button
                onClick={handleClosePrintModal}
                className="px-4 py-2 bg-gray-300 text-gray-800 rounded-md hover:bg-gray-400 transition-colors duration-200 font-medium shadow-md"
                >
                Tutup
                </button>
                </div>
                </div>
                </div>
            )}

            {/* Modal Konfirmasi Hapus */}
            {showConfirmModal && (
                <div className="confirm-modal">
                <div className="confirm-modal-content">
                <p className="text-lg font-semibold mb-4">Anda yakin ingin menghapus nota ini?</p>
                <div className="flex justify-center space-x-4">
                <button
                onClick={confirmDelete}
                className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors duration-200 font-medium"
                >
                Ya, Hapus
                </button>
                <button
                onClick={cancelDelete}
                className="px-4 py-2 bg-gray-300 text-gray-800 rounded-md hover:bg-gray-400 transition-colors duration-200 font-medium"
                >
                Batal
                </button>
                </div>
                </div>
                </div>
            )}
            </div>
    );
};

export default App;
