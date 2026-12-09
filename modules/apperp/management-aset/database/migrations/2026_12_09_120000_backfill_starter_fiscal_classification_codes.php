<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Mengisi kode bawaan pada klasifikasi fiskal starter yang masih kosong.
 */
return new class extends Migration
{
    private const CODES = [
        'id:pmk72-2023:kelompok-1:v1' => 'K1',
        'id:pmk72-2023:kelompok-2:v1' => 'K2',
        'id:pmk72-2023:kelompok-3:v1' => 'K3',
        'id:pmk72-2023:kelompok-4:v1' => 'K4',
        'id:pmk72-2023:bangunan-permanen:v1' => 'BP',
        'id:pmk72-2023:bangunan-tidak-permanen:v1' => 'BT',
        'id:pmk72-2023:tanah-bukan-objek-penyusutan:v1' => 'TNH',
    ];

    public function up(): void
    {
        foreach (self::CODES as $templateKey => $code) {
            DB::table('aset_m_kelompok_harta_fiskal')
                ->where('template_key', $templateKey)
                ->whereNull('kode')
                ->update(['kode' => $code]);
        }
    }
};
