<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::statement(<<<'SQL'
            UPDATE aset_tr_permintaan_pengadaan_aset_details AS item
            SET nama_aset = line.nama_aset, updated_at = CURRENT_TIMESTAMP
            FROM aset_tr_perencanaan_aset_details AS line
            JOIN aset_tr_perencanaan_aset AS plan
              ON plan.tenant_id = line.tenant_id AND plan.id = line.planning_id
            JOIN aset_m_jenis_aset AS category
              ON category.tenant_id = line.tenant_id AND category.id = line.jenis_aset_id
            JOIN aset_tr_permintaan_pengadaan_aset AS request
              ON request.tenant_id = plan.tenant_id AND request.legal_entity_id = plan.legal_entity_id
            WHERE item.tenant_id = line.tenant_id AND item.planning_detail_id = line.id
              AND item.request_id = request.id AND item.jenis_aset_id = line.jenis_aset_id
              AND line.planned_asset_id IS NOT NULL
              AND item.nama_aset = category.nama AND item.nama_aset <> line.nama_aset
            SQL);
    }

    public function down(): void
    {
        // Nama barang yang sudah dikoreksi tetap berlaku pada versi sebelumnya.
    }
};
