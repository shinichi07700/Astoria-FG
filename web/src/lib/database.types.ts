export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string
          created_at: string
          detail: string
          entity: string
          id: number
          role: string
          ts: string
          user_name: string
        }
        ComputedFields: never
        Insert: {
          action?: string
          created_at?: string
          detail?: string
          entity?: string
          id?: never
          role?: string
          ts?: string
          user_name?: string
        }
        Update: {
          action?: string
          created_at?: string
          detail?: string
          entity?: string
          id?: never
          role?: string
          ts?: string
          user_name?: string
        }
        Relationships: []
      }
      bom_lines: {
        Row: {
          bom_id: string
          id: number
          loss_pct: number
          material_code: string
          note: string
          pct: number
          qty_per_batch: number
          qty_per_unit: number
          section: string
          sort: number
          supported_by: string
          unit: string
        }
        ComputedFields: never
        Insert: {
          bom_id: string
          id?: never
          loss_pct?: number
          material_code?: string
          note?: string
          pct?: number
          qty_per_batch?: number
          qty_per_unit?: number
          section?: string
          sort?: number
          supported_by?: string
          unit?: string
        }
        Update: {
          bom_id?: string
          id?: never
          loss_pct?: number
          material_code?: string
          note?: string
          pct?: number
          qty_per_batch?: number
          qty_per_unit?: number
          section?: string
          sort?: number
          supported_by?: string
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "bom_lines_bom_id_fkey"
            columns: ["bom_id"]
            isOneToOne: false
            referencedRelation: "boms"
            referencedColumns: ["id"]
          },
        ]
      }
      boms: {
        Row: {
          batch_size: string
          batch_yield: number
          bulk_code: string
          customer: string
          customer_id: string | null
          fg_id: string
          formula_id: string | null
          id: string
          mulai_berlaku: string
          no_bom: string
          no_customer: string
          packaging_id: string | null
          revision: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_size?: string
          batch_yield?: number
          bulk_code?: string
          customer?: string
          customer_id?: string | null
          fg_id?: string
          formula_id?: string | null
          id: string
          mulai_berlaku?: string
          no_bom?: string
          no_customer?: string
          packaging_id?: string | null
          revision?: number
          status?: string
          updated_at?: string
        }
        Update: {
          batch_size?: string
          batch_yield?: number
          bulk_code?: string
          customer?: string
          customer_id?: string | null
          fg_id?: string
          formula_id?: string | null
          id?: string
          mulai_berlaku?: string
          no_bom?: string
          no_customer?: string
          packaging_id?: string | null
          revision?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "boms_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "m_customer"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boms_formula_id_fkey"
            columns: ["formula_id"]
            isOneToOne: false
            referencedRelation: "m_formula"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boms_packaging_id_fkey"
            columns: ["packaging_id"]
            isOneToOne: false
            referencedRelation: "m_packaging"
            referencedColumns: ["id"]
          },
        ]
      }
      fg_master: {
        Row: {
          app: string
          brand_id: string | null
          deskripsi: string
          discontinue: boolean
          diubah_oleh: string
          ffs: string
          form: string
          formula_id: string | null
          fps: string
          id: string
          kode_fg: string
          kode_na: string
          legacy_code: string
          netto_ml: number
          packaging_id: string | null
          rev: number
          seq: number
          size_letter: string
          status: string
          tgl_expire: string
          updated_at: string
          waktu_update: string
        }
        ComputedFields: never
        Insert: {
          app?: string
          brand_id?: string | null
          deskripsi?: string
          discontinue?: boolean
          diubah_oleh?: string
          ffs?: string
          form?: string
          formula_id?: string | null
          fps?: string
          id: string
          kode_fg?: string
          kode_na?: string
          legacy_code?: string
          netto_ml?: number
          packaging_id?: string | null
          rev?: number
          seq?: number
          size_letter?: string
          status?: string
          tgl_expire?: string
          updated_at?: string
          waktu_update?: string
        }
        Update: {
          app?: string
          brand_id?: string | null
          deskripsi?: string
          discontinue?: boolean
          diubah_oleh?: string
          ffs?: string
          form?: string
          formula_id?: string | null
          fps?: string
          id?: string
          kode_fg?: string
          kode_na?: string
          legacy_code?: string
          netto_ml?: number
          packaging_id?: string | null
          rev?: number
          seq?: number
          size_letter?: string
          status?: string
          tgl_expire?: string
          updated_at?: string
          waktu_update?: string
        }
        Relationships: [
          {
            foreignKeyName: "fg_master_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "m_brand"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fg_master_formula_id_fkey"
            columns: ["formula_id"]
            isOneToOne: false
            referencedRelation: "m_formula"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fg_master_packaging_id_fkey"
            columns: ["packaging_id"]
            isOneToOne: false
            referencedRelation: "m_packaging"
            referencedColumns: ["id"]
          },
        ]
      }
      m_brand: {
        Row: {
          customer_id: string | null
          customer_ids: NonNullable<Json>
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          customer_id?: string | null
          customer_ids?: NonNullable<Json>
          id: string
          name?: string
          updated_at?: string
        }
        Update: {
          customer_id?: string | null
          customer_ids?: NonNullable<Json>
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "m_brand_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "m_customer"
            referencedColumns: ["id"]
          },
        ]
      }
      m_customer: {
        Row: {
          address: string
          contact: string
          email: string
          id: string
          name: string
          pic: string
          sales: string
          sales_ids: NonNullable<Json>
          terms: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          contact?: string
          email?: string
          id: string
          name?: string
          pic?: string
          sales?: string
          sales_ids?: NonNullable<Json>
          terms?: string
          updated_at?: string
        }
        Update: {
          address?: string
          contact?: string
          email?: string
          id?: string
          name?: string
          pic?: string
          sales?: string
          sales_ids?: NonNullable<Json>
          terms?: string
          updated_at?: string
        }
        Relationships: []
      }
      m_formula: {
        Row: {
          bj: number
          customer_id: string | null
          dosage_form: string
          formulator_id: string | null
          id: string
          kategori: string
          lines: NonNullable<Json>
          note: string
          pdr_no: string
          ph_max: number | null
          ph_min: number | null
          product_name: string
          special_handling: NonNullable<Json>
          stab_t50: string
          stab_tk: string
          stab_tkul: string
          stab_tm: string
          updated_at: string
          urutan: number
          variant: string
          viscosity: string
        }
        ComputedFields: never
        Insert: {
          bj?: number
          customer_id?: string | null
          dosage_form?: string
          formulator_id?: string | null
          id: string
          kategori?: string
          lines?: NonNullable<Json>
          note?: string
          pdr_no?: string
          ph_max?: number | null
          ph_min?: number | null
          product_name?: string
          special_handling?: NonNullable<Json>
          stab_t50?: string
          stab_tk?: string
          stab_tkul?: string
          stab_tm?: string
          updated_at?: string
          urutan?: number
          variant?: string
          viscosity?: string
        }
        Update: {
          bj?: number
          customer_id?: string | null
          dosage_form?: string
          formulator_id?: string | null
          id?: string
          kategori?: string
          lines?: NonNullable<Json>
          note?: string
          pdr_no?: string
          ph_max?: number | null
          ph_min?: number | null
          product_name?: string
          special_handling?: NonNullable<Json>
          stab_t50?: string
          stab_tk?: string
          stab_tkul?: string
          stab_tm?: string
          updated_at?: string
          urutan?: number
          variant?: string
          viscosity?: string
        }
        Relationships: [
          {
            foreignKeyName: "m_formula_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "m_customer"
            referencedColumns: ["id"]
          },
        ]
      }
      m_formula_lab: {
        Row: {
          analyst: string
          appearance: string
          bj: number | null
          by: string
          expiry: string
          id: string
          lab_ref: string
          note: string
          odor: string
          ph_result: number | null
          specs: NonNullable<Json>
          spr_ref: string
          status: string
          storage_temp: string
          test_date: string
          tpc: string
          updated: string
          viscosity: string
          ym: string
        }
        ComputedFields: never
        Insert: {
          analyst?: string
          appearance?: string
          bj?: number | null
          by?: string
          expiry?: string
          id: string
          lab_ref?: string
          note?: string
          odor?: string
          ph_result?: number | null
          specs?: NonNullable<Json>
          spr_ref?: string
          status?: string
          storage_temp?: string
          test_date?: string
          tpc?: string
          updated?: string
          viscosity?: string
          ym?: string
        }
        Update: {
          analyst?: string
          appearance?: string
          bj?: number | null
          by?: string
          expiry?: string
          id?: string
          lab_ref?: string
          note?: string
          odor?: string
          ph_result?: number | null
          specs?: NonNullable<Json>
          spr_ref?: string
          status?: string
          storage_temp?: string
          test_date?: string
          tpc?: string
          updated?: string
          viscosity?: string
          ym?: string
        }
        Relationships: []
      }
      m_formula_machine: {
        Row: {
          by: string
          equipment: NonNullable<Json>
          id: string
          mixer_id: string
          mixer_name: string
          note: string
          phases: NonNullable<Json>
          status: string
          updated: string
          vacuum: string
          vessel: string
        }
        ComputedFields: never
        Insert: {
          by?: string
          equipment?: NonNullable<Json>
          id: string
          mixer_id?: string
          mixer_name?: string
          note?: string
          phases?: NonNullable<Json>
          status?: string
          updated?: string
          vacuum?: string
          vessel?: string
        }
        Update: {
          by?: string
          equipment?: NonNullable<Json>
          id?: string
          mixer_id?: string
          mixer_name?: string
          note?: string
          phases?: NonNullable<Json>
          status?: string
          updated?: string
          vacuum?: string
          vessel?: string
        }
        Relationships: []
      }
      m_formula_stab: {
        Row: {
          by: string
          compat_ref: string
          id: string
          micro_ref: string
          note: string
          obs: NonNullable<Json>
          panel_ref: string
          protocol: string
          stab_ref: string
          start_date: string
          status: string
          updated: string
          weeks_observed: number
          weeks_total: number
        }
        ComputedFields: never
        Insert: {
          by?: string
          compat_ref?: string
          id: string
          micro_ref?: string
          note?: string
          obs?: NonNullable<Json>
          panel_ref?: string
          protocol?: string
          stab_ref?: string
          start_date?: string
          status?: string
          updated?: string
          weeks_observed?: number
          weeks_total?: number
        }
        Update: {
          by?: string
          compat_ref?: string
          id?: string
          micro_ref?: string
          note?: string
          obs?: NonNullable<Json>
          panel_ref?: string
          protocol?: string
          stab_ref?: string
          start_date?: string
          status?: string
          updated?: string
          weeks_observed?: number
          weeks_total?: number
        }
        Relationships: []
      }
      m_formulator: {
        Row: {
          active: boolean
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          id: string
          name?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      m_mixer: {
        Row: {
          active: boolean
          capacity_kg: number
          id: string
          name: string
          updated_at: string
          vessel: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          capacity_kg?: number
          id: string
          name?: string
          updated_at?: string
          vessel?: string
        }
        Update: {
          active?: boolean
          capacity_kg?: number
          id?: string
          name?: string
          updated_at?: string
          vessel?: string
        }
        Relationships: []
      }
      m_packaging: {
        Row: {
          bulk_status: string
          container: NonNullable<Json>
          customer_id: string | null
          doc_date: string
          fill_max_ml: number | null
          fill_min_ml: number | null
          fill_tol_pct: number
          fps_doc_no: string
          id: string
          inkjet_syntax: string
          lines: NonNullable<Json>
          machines: NonNullable<Json>
          mbox_qty: number
          note: string
          print_positions: NonNullable<Json>
          product_name: string
          revisi: number
          source_doc_name: string
          steps: NonNullable<Json>
          storage_temp: string
          updated_at: string
          urutan_varian: number
          variants: NonNullable<Json>
          volume_ml: number
        }
        ComputedFields: never
        Insert: {
          bulk_status?: string
          container?: NonNullable<Json>
          customer_id?: string | null
          doc_date?: string
          fill_max_ml?: number | null
          fill_min_ml?: number | null
          fill_tol_pct?: number
          fps_doc_no?: string
          id: string
          inkjet_syntax?: string
          lines?: NonNullable<Json>
          machines?: NonNullable<Json>
          mbox_qty?: number
          note?: string
          print_positions?: NonNullable<Json>
          product_name?: string
          revisi?: number
          source_doc_name?: string
          steps?: NonNullable<Json>
          storage_temp?: string
          updated_at?: string
          urutan_varian?: number
          variants?: NonNullable<Json>
          volume_ml?: number
        }
        Update: {
          bulk_status?: string
          container?: NonNullable<Json>
          customer_id?: string | null
          doc_date?: string
          fill_max_ml?: number | null
          fill_min_ml?: number | null
          fill_tol_pct?: number
          fps_doc_no?: string
          id?: string
          inkjet_syntax?: string
          lines?: NonNullable<Json>
          machines?: NonNullable<Json>
          mbox_qty?: number
          note?: string
          print_positions?: NonNullable<Json>
          product_name?: string
          revisi?: number
          source_doc_name?: string
          steps?: NonNullable<Json>
          storage_temp?: string
          updated_at?: string
          urutan_varian?: number
          variants?: NonNullable<Json>
          volume_ml?: number
        }
        Relationships: [
          {
            foreignKeyName: "m_packaging_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "m_customer"
            referencedColumns: ["id"]
          },
        ]
      }
      m_sales: {
        Row: {
          active: boolean
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          id: string
          name?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      m_supplier: {
        Row: {
          address: string
          category: string
          contact: string
          id: string
          name: string
          pic: string
          terms: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          category?: string
          contact?: string
          id: string
          name?: string
          pic?: string
          terms?: string
          updated_at?: string
        }
        Update: {
          address?: string
          category?: string
          contact?: string
          id?: string
          name?: string
          pic?: string
          terms?: string
          updated_at?: string
        }
        Relationships: []
      }
      materials: {
        Row: {
          appearance: string
          category: string
          code: string
          lead_days: number
          moq: number
          name: string
          remark: string
          sediaan: string
          stock_qty: number
          stocked: boolean
          supplier: string
          supplier_id: string | null
          supplier_links: NonNullable<Json>
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appearance?: string
          category?: string
          code: string
          lead_days?: number
          moq?: number
          name?: string
          remark?: string
          sediaan?: string
          stock_qty?: number
          stocked?: boolean
          supplier?: string
          supplier_id?: string | null
          supplier_links?: NonNullable<Json>
          unit?: string
          updated_at?: string
        }
        Update: {
          appearance?: string
          category?: string
          code?: string
          lead_days?: number
          moq?: number
          name?: string
          remark?: string
          sediaan?: string
          stock_qty?: number
          stocked?: boolean
          supplier?: string
          supplier_id?: string | null
          supplier_links?: NonNullable<Json>
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "materials_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "m_supplier"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_kv: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      profiles: {
        Row: {
          email: string
          emp_id: string
          full_name: string
          id: string
          pw_temp: boolean
          role: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          email?: string
          emp_id?: string
          full_name?: string
          id: string
          pw_temp?: boolean
          role?: string
          updated_at?: string
        }
        Update: {
          email?: string
          emp_id?: string
          full_name?: string
          id?: string
          pw_temp?: boolean
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
      requests: {
        Row: {
          created_at: string
          id: string
          no_doc: string
          payload: NonNullable<Json>
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          no_doc?: string
          payload?: NonNullable<Json>
          type?: string
        }
        Update: {
          created_at?: string
          id?: string
          no_doc?: string
          payload?: NonNullable<Json>
          type?: string
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          level: string
          perm_key: string
          role: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          level: string
          perm_key: string
          role: string
          updated_at?: string
        }
        Update: {
          level?: string
          perm_key?: string
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
      sims: {
        Row: {
          created_at: string
          id: string
          no_sim: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          no_sim?: string
          payload?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          id?: string
          no_sim?: string
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
      t_btip_transfer: {
        Row: {
          bulk_code: string
          campaign_no: string
          created_at: string
          from_vessel: string
          id: string
          note: string
          qa_by: string
          qty: number
          status: string
          to_hopper: string
          transfer_no: string
          transferred_at: string
          transferred_by: string
          uom: string
          updated_at: string
          wo_id: string | null
        }
        ComputedFields: never
        Insert: {
          bulk_code?: string
          campaign_no?: string
          created_at?: string
          from_vessel?: string
          id: string
          note?: string
          qa_by?: string
          qty?: number
          status?: string
          to_hopper?: string
          transfer_no?: string
          transferred_at?: string
          transferred_by?: string
          uom?: string
          updated_at?: string
          wo_id?: string | null
        }
        Update: {
          bulk_code?: string
          campaign_no?: string
          created_at?: string
          from_vessel?: string
          id?: string
          note?: string
          qa_by?: string
          qty?: number
          status?: string
          to_hopper?: string
          transfer_no?: string
          transferred_at?: string
          transferred_by?: string
          uom?: string
          updated_at?: string
          wo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "t_btip_transfer_wo_id_fkey"
            columns: ["wo_id"]
            isOneToOne: false
            referencedRelation: "t_work_order_bulk"
            referencedColumns: ["id"]
          },
        ]
      }
      t_calloff: {
        Row: {
          call_off_no: string
          created_at: string
          customer_id: string | null
          fg_id: string | null
          id: string
          material_code: string
          material_name: string
          qty: number
          required_by: string | null
          so_id: string | null
          status: string
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          call_off_no?: string
          created_at?: string
          customer_id?: string | null
          fg_id?: string | null
          id: string
          material_code?: string
          material_name?: string
          qty?: number
          required_by?: string | null
          so_id?: string | null
          status?: string
          unit?: string
          updated_at?: string
        }
        Update: {
          call_off_no?: string
          created_at?: string
          customer_id?: string | null
          fg_id?: string | null
          id?: string
          material_code?: string
          material_name?: string
          qty?: number
          required_by?: string | null
          so_id?: string | null
          status?: string
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "t_calloff_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "m_customer"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_calloff_fg_id_fkey"
            columns: ["fg_id"]
            isOneToOne: false
            referencedRelation: "fg_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_calloff_so_id_fkey"
            columns: ["so_id"]
            isOneToOne: false
            referencedRelation: "t_sales_order"
            referencedColumns: ["id"]
          },
        ]
      }
      t_customer_po: {
        Row: {
          created_at: string
          created_by: string
          customer_id: string | null
          id: string
          note: string
          po_date: string | null
          po_no: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          customer_id?: string | null
          id: string
          note?: string
          po_date?: string | null
          po_no?: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          customer_id?: string | null
          id?: string
          note?: string
          po_date?: string | null
          po_no?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "t_customer_po_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "m_customer"
            referencedColumns: ["id"]
          },
        ]
      }
      t_customer_po_line: {
        Row: {
          created_at: string
          delivery_date: string | null
          fg_id: string | null
          id: string
          kode_barang: string
          line_no: number
          note: string
          po_id: string
          qty: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivery_date?: string | null
          fg_id?: string | null
          id: string
          kode_barang?: string
          line_no?: number
          note?: string
          po_id: string
          qty?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          delivery_date?: string | null
          fg_id?: string | null
          id?: string
          kode_barang?: string
          line_no?: number
          note?: string
          po_id?: string
          qty?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "t_customer_po_line_fg_id_fkey"
            columns: ["fg_id"]
            isOneToOne: false
            referencedRelation: "fg_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_customer_po_line_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "t_customer_po"
            referencedColumns: ["id"]
          },
        ]
      }
      t_delivery_line: {
        Row: {
          batch_lot: string
          created_at: string
          do_id: string | null
          fg_receipt_id: string | null
          id: string
          kode_fg: string
          note: string
          qty: number
          uom: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_lot?: string
          created_at?: string
          do_id?: string | null
          fg_receipt_id?: string | null
          id: string
          kode_fg?: string
          note?: string
          qty?: number
          uom?: string
          updated_at?: string
        }
        Update: {
          batch_lot?: string
          created_at?: string
          do_id?: string | null
          fg_receipt_id?: string | null
          id?: string
          kode_fg?: string
          note?: string
          qty?: number
          uom?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "t_delivery_line_do_id_fkey"
            columns: ["do_id"]
            isOneToOne: false
            referencedRelation: "t_delivery_order"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_delivery_line_fg_receipt_id_fkey"
            columns: ["fg_receipt_id"]
            isOneToOne: false
            referencedRelation: "t_fg_receipt"
            referencedColumns: ["id"]
          },
        ]
      }
      t_delivery_order: {
        Row: {
          created_at: string
          customer_id: string | null
          customer_name: string
          delivered_at: string
          driver: string
          fg_id: string | null
          id: string
          kode_fg: string
          note: string
          sj_no: string
          so_id: string | null
          status: string
          updated_at: string
          vehicle: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_id?: string | null
          customer_name?: string
          delivered_at?: string
          driver?: string
          fg_id?: string | null
          id: string
          kode_fg?: string
          note?: string
          sj_no?: string
          so_id?: string | null
          status?: string
          updated_at?: string
          vehicle?: string
        }
        Update: {
          created_at?: string
          customer_id?: string | null
          customer_name?: string
          delivered_at?: string
          driver?: string
          fg_id?: string | null
          id?: string
          kode_fg?: string
          note?: string
          sj_no?: string
          so_id?: string | null
          status?: string
          updated_at?: string
          vehicle?: string
        }
        Relationships: [
          {
            foreignKeyName: "t_delivery_order_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "m_customer"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_delivery_order_fg_id_fkey"
            columns: ["fg_id"]
            isOneToOne: false
            referencedRelation: "fg_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_delivery_order_so_id_fkey"
            columns: ["so_id"]
            isOneToOne: false
            referencedRelation: "t_sales_order"
            referencedColumns: ["id"]
          },
        ]
      }
      t_fg_receipt: {
        Row: {
          backflush: NonNullable<Json>
          batch_lot: string
          campaign_no: string
          created_at: string
          expiry: string | null
          fg_id: string | null
          id: string
          kode_fg: string
          note: string
          produced_at: string
          qty: number
          qty_on_hand: number
          receipt_no: string
          received_at: string | null
          received_by: string
          release_id: string | null
          uom: string
          updated_at: string
          wo_pack_id: string | null
        }
        ComputedFields: never
        Insert: {
          backflush?: NonNullable<Json>
          batch_lot?: string
          campaign_no?: string
          created_at?: string
          expiry?: string | null
          fg_id?: string | null
          id: string
          kode_fg?: string
          note?: string
          produced_at?: string
          qty?: number
          qty_on_hand?: number
          receipt_no?: string
          received_at?: string | null
          received_by?: string
          release_id?: string | null
          uom?: string
          updated_at?: string
          wo_pack_id?: string | null
        }
        Update: {
          backflush?: NonNullable<Json>
          batch_lot?: string
          campaign_no?: string
          created_at?: string
          expiry?: string | null
          fg_id?: string | null
          id?: string
          kode_fg?: string
          note?: string
          produced_at?: string
          qty?: number
          qty_on_hand?: number
          receipt_no?: string
          received_at?: string | null
          received_by?: string
          release_id?: string | null
          uom?: string
          updated_at?: string
          wo_pack_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "t_fg_receipt_fg_id_fkey"
            columns: ["fg_id"]
            isOneToOne: false
            referencedRelation: "fg_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_fg_receipt_release_id_fkey"
            columns: ["release_id"]
            isOneToOne: false
            referencedRelation: "t_release"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_fg_receipt_wo_pack_id_fkey"
            columns: ["wo_pack_id"]
            isOneToOne: false
            referencedRelation: "t_work_order_pack"
            referencedColumns: ["id"]
          },
        ]
      }
      t_fg_txn: {
        Row: {
          created_at: string
          do_id: string | null
          fg_id: string | null
          fg_receipt_id: string | null
          id: string
          kode_fg: string
          note: string
          qty: number
          ref_id: string
          ref_type: string
          txn_at: string
          txn_type: string
          uom: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          do_id?: string | null
          fg_id?: string | null
          fg_receipt_id?: string | null
          id: string
          kode_fg?: string
          note?: string
          qty?: number
          ref_id?: string
          ref_type?: string
          txn_at?: string
          txn_type?: string
          uom?: string
        }
        Update: {
          created_at?: string
          do_id?: string | null
          fg_id?: string | null
          fg_receipt_id?: string | null
          id?: string
          kode_fg?: string
          note?: string
          qty?: number
          ref_id?: string
          ref_type?: string
          txn_at?: string
          txn_type?: string
          uom?: string
        }
        Relationships: [
          {
            foreignKeyName: "t_fg_txn_do_id_fkey"
            columns: ["do_id"]
            isOneToOne: false
            referencedRelation: "t_delivery_order"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_fg_txn_fg_id_fkey"
            columns: ["fg_id"]
            isOneToOne: false
            referencedRelation: "fg_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_fg_txn_fg_receipt_id_fkey"
            columns: ["fg_receipt_id"]
            isOneToOne: false
            referencedRelation: "t_fg_receipt"
            referencedColumns: ["id"]
          },
        ]
      }
      t_inventory_lot: {
        Row: {
          coa_ref: string
          created_at: string
          expiry: string | null
          halal_ref: string
          id: string
          lot_no: string
          material_code: string
          material_name: string
          msds_ref: string
          note: string
          po_id: string | null
          qty: number
          qty_received: number
          received_at: string | null
          status: string
          uom: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          coa_ref?: string
          created_at?: string
          expiry?: string | null
          halal_ref?: string
          id: string
          lot_no?: string
          material_code?: string
          material_name?: string
          msds_ref?: string
          note?: string
          po_id?: string | null
          qty?: number
          qty_received?: number
          received_at?: string | null
          status?: string
          uom?: string
          updated_at?: string
        }
        Update: {
          coa_ref?: string
          created_at?: string
          expiry?: string | null
          halal_ref?: string
          id?: string
          lot_no?: string
          material_code?: string
          material_name?: string
          msds_ref?: string
          note?: string
          po_id?: string | null
          qty?: number
          qty_received?: number
          received_at?: string | null
          status?: string
          uom?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "t_inventory_lot_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "t_purchase_order"
            referencedColumns: ["id"]
          },
        ]
      }
      t_inventory_txn: {
        Row: {
          created_at: string
          id: string
          lot_id: string | null
          material_code: string
          material_name: string
          note: string
          qty: number
          ref_id: string
          ref_type: string
          txn_at: string
          txn_type: string
          uom: string
          wo_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          lot_id?: string | null
          material_code?: string
          material_name?: string
          note?: string
          qty?: number
          ref_id?: string
          ref_type?: string
          txn_at?: string
          txn_type?: string
          uom?: string
          wo_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          lot_id?: string | null
          material_code?: string
          material_name?: string
          note?: string
          qty?: number
          ref_id?: string
          ref_type?: string
          txn_at?: string
          txn_type?: string
          uom?: string
          wo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "t_inventory_txn_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "t_inventory_lot"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_inventory_txn_wo_id_fkey"
            columns: ["wo_id"]
            isOneToOne: false
            referencedRelation: "t_work_order_bulk"
            referencedColumns: ["id"]
          },
        ]
      }
      t_ipc_record: {
        Row: {
          campaign_no: string
          checks: NonNullable<Json>
          created_at: string
          fg_id: string | null
          id: string
          inspector: string
          ipc_no: string
          ipc_type: string
          note: string
          recorded_at: string
          result: string
          updated_at: string
          wo_id: string
          wo_ref: string
        }
        ComputedFields: never
        Insert: {
          campaign_no?: string
          checks?: NonNullable<Json>
          created_at?: string
          fg_id?: string | null
          id: string
          inspector?: string
          ipc_no?: string
          ipc_type?: string
          note?: string
          recorded_at?: string
          result?: string
          updated_at?: string
          wo_id?: string
          wo_ref?: string
        }
        Update: {
          campaign_no?: string
          checks?: NonNullable<Json>
          created_at?: string
          fg_id?: string | null
          id?: string
          inspector?: string
          ipc_no?: string
          ipc_type?: string
          note?: string
          recorded_at?: string
          result?: string
          updated_at?: string
          wo_id?: string
          wo_ref?: string
        }
        Relationships: [
          {
            foreignKeyName: "t_ipc_record_fg_id_fkey"
            columns: ["fg_id"]
            isOneToOne: false
            referencedRelation: "fg_master"
            referencedColumns: ["id"]
          },
        ]
      }
      t_line_clearance: {
        Row: {
          campaign_no: string
          checklist: NonNullable<Json>
          clearance_no: string
          clearance_type: string
          created_at: string
          id: string
          note: string
          qc_signer: string
          qc_time: string
          status: string
          updated_at: string
          wo_id: string
          wo_ref: string
          wo_type: string
        }
        ComputedFields: never
        Insert: {
          campaign_no?: string
          checklist?: NonNullable<Json>
          clearance_no?: string
          clearance_type?: string
          created_at?: string
          id: string
          note?: string
          qc_signer?: string
          qc_time?: string
          status?: string
          updated_at?: string
          wo_id?: string
          wo_ref?: string
          wo_type?: string
        }
        Update: {
          campaign_no?: string
          checklist?: NonNullable<Json>
          clearance_no?: string
          clearance_type?: string
          created_at?: string
          id?: string
          note?: string
          qc_signer?: string
          qc_time?: string
          status?: string
          updated_at?: string
          wo_id?: string
          wo_ref?: string
          wo_type?: string
        }
        Relationships: []
      }
      t_purchase_order: {
        Row: {
          created_at: string
          eta: string | null
          id: string
          lead_days: number
          material_code: string
          material_name: string
          note: string
          po_no: string
          pr_id: string | null
          qty: number
          received_qty: number
          status: string
          supplier: string
          supplier_id: string | null
          unit: string
          unit_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          eta?: string | null
          id: string
          lead_days?: number
          material_code?: string
          material_name?: string
          note?: string
          po_no?: string
          pr_id?: string | null
          qty?: number
          received_qty?: number
          status?: string
          supplier?: string
          supplier_id?: string | null
          unit?: string
          unit_price?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          eta?: string | null
          id?: string
          lead_days?: number
          material_code?: string
          material_name?: string
          note?: string
          po_no?: string
          pr_id?: string | null
          qty?: number
          received_qty?: number
          status?: string
          supplier?: string
          supplier_id?: string | null
          unit?: string
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "t_purchase_order_pr_id_fkey"
            columns: ["pr_id"]
            isOneToOne: false
            referencedRelation: "t_purchase_req"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_purchase_order_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "m_supplier"
            referencedColumns: ["id"]
          },
        ]
      }
      t_purchase_req: {
        Row: {
          created_at: string
          fg_id: string | null
          id: string
          material_code: string
          material_name: string
          moq: number
          net_qty: number
          qty: number
          req_no: string
          required_by: string | null
          so_id: string | null
          status: string
          supplier: string
          supplier_id: string | null
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fg_id?: string | null
          id: string
          material_code?: string
          material_name?: string
          moq?: number
          net_qty?: number
          qty?: number
          req_no?: string
          required_by?: string | null
          so_id?: string | null
          status?: string
          supplier?: string
          supplier_id?: string | null
          unit?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          fg_id?: string | null
          id?: string
          material_code?: string
          material_name?: string
          moq?: number
          net_qty?: number
          qty?: number
          req_no?: string
          required_by?: string | null
          so_id?: string | null
          status?: string
          supplier?: string
          supplier_id?: string | null
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "t_purchase_req_fg_id_fkey"
            columns: ["fg_id"]
            isOneToOne: false
            referencedRelation: "fg_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_purchase_req_so_id_fkey"
            columns: ["so_id"]
            isOneToOne: false
            referencedRelation: "t_sales_order"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_purchase_req_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "m_supplier"
            referencedColumns: ["id"]
          },
        ]
      }
      t_release: {
        Row: {
          batch_lot: string
          campaign_no: string
          created_at: string
          disposition: string
          fg_id: string | null
          id: string
          note: string
          qa_copy: string
          qc_copy: string
          release_no: string
          released_at: string
          signer: string
          updated_at: string
          wo_pack_id: string | null
        }
        ComputedFields: never
        Insert: {
          batch_lot?: string
          campaign_no?: string
          created_at?: string
          disposition?: string
          fg_id?: string | null
          id: string
          note?: string
          qa_copy?: string
          qc_copy?: string
          release_no?: string
          released_at?: string
          signer?: string
          updated_at?: string
          wo_pack_id?: string | null
        }
        Update: {
          batch_lot?: string
          campaign_no?: string
          created_at?: string
          disposition?: string
          fg_id?: string | null
          id?: string
          note?: string
          qa_copy?: string
          qc_copy?: string
          release_no?: string
          released_at?: string
          signer?: string
          updated_at?: string
          wo_pack_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "t_release_fg_id_fkey"
            columns: ["fg_id"]
            isOneToOne: false
            referencedRelation: "fg_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_release_wo_pack_id_fkey"
            columns: ["wo_pack_id"]
            isOneToOne: false
            referencedRelation: "t_work_order_pack"
            referencedColumns: ["id"]
          },
        ]
      }
      t_sales_order: {
        Row: {
          created_at: string
          created_by: string
          customer_id: string | null
          delivery_date: string | null
          fg_id: string | null
          id: string
          kode_barang: string
          netto_per_unit: number
          no_so: string
          note: string
          order_qty: number
          po_line_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          customer_id?: string | null
          delivery_date?: string | null
          fg_id?: string | null
          id: string
          kode_barang?: string
          netto_per_unit?: number
          no_so?: string
          note?: string
          order_qty?: number
          po_line_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          customer_id?: string | null
          delivery_date?: string | null
          fg_id?: string | null
          id?: string
          kode_barang?: string
          netto_per_unit?: number
          no_so?: string
          note?: string
          order_qty?: number
          po_line_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "t_sales_order_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "m_customer"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_sales_order_fg_id_fkey"
            columns: ["fg_id"]
            isOneToOne: false
            referencedRelation: "fg_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_sales_order_po_line_id_fkey"
            columns: ["po_line_id"]
            isOneToOne: false
            referencedRelation: "t_customer_po_line"
            referencedColumns: ["id"]
          },
        ]
      }
      t_staging: {
        Row: {
          campaign_no: string
          created_at: string
          doc_type: string
          fg_id: string | null
          id: string
          lot_id: string | null
          lot_no: string
          material_code: string
          material_name: string
          note: string
          qty: number
          staging_no: string
          status: string
          uom: string
          updated_at: string
          weighed_at: string
          weighed_by: string
          wo_id: string | null
        }
        ComputedFields: never
        Insert: {
          campaign_no?: string
          created_at?: string
          doc_type?: string
          fg_id?: string | null
          id: string
          lot_id?: string | null
          lot_no?: string
          material_code?: string
          material_name?: string
          note?: string
          qty?: number
          staging_no?: string
          status?: string
          uom?: string
          updated_at?: string
          weighed_at?: string
          weighed_by?: string
          wo_id?: string | null
        }
        Update: {
          campaign_no?: string
          created_at?: string
          doc_type?: string
          fg_id?: string | null
          id?: string
          lot_id?: string | null
          lot_no?: string
          material_code?: string
          material_name?: string
          note?: string
          qty?: number
          staging_no?: string
          status?: string
          uom?: string
          updated_at?: string
          weighed_at?: string
          weighed_by?: string
          wo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "t_staging_fg_id_fkey"
            columns: ["fg_id"]
            isOneToOne: false
            referencedRelation: "fg_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_staging_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "t_inventory_lot"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_staging_wo_id_fkey"
            columns: ["wo_id"]
            isOneToOne: false
            referencedRelation: "t_work_order_bulk"
            referencedColumns: ["id"]
          },
        ]
      }
      t_wo_bulk_phase: {
        Row: {
          actual_kg: number
          created_at: string
          ended_at: string
          homogenizer_hz: number
          id: string
          material_code: string
          material_name: string
          note: string
          operator: string
          phase_name: string
          phase_no: number
          started_at: string
          temperature_c: number
          theoretical_kg: number
          updated_at: string
          vessel: string
          wo_id: string | null
        }
        ComputedFields: never
        Insert: {
          actual_kg?: number
          created_at?: string
          ended_at?: string
          homogenizer_hz?: number
          id: string
          material_code?: string
          material_name?: string
          note?: string
          operator?: string
          phase_name?: string
          phase_no?: number
          started_at?: string
          temperature_c?: number
          theoretical_kg?: number
          updated_at?: string
          vessel?: string
          wo_id?: string | null
        }
        Update: {
          actual_kg?: number
          created_at?: string
          ended_at?: string
          homogenizer_hz?: number
          id?: string
          material_code?: string
          material_name?: string
          note?: string
          operator?: string
          phase_name?: string
          phase_no?: number
          started_at?: string
          temperature_c?: number
          theoretical_kg?: number
          updated_at?: string
          vessel?: string
          wo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "t_wo_bulk_phase_wo_id_fkey"
            columns: ["wo_id"]
            isOneToOne: false
            referencedRelation: "t_work_order_bulk"
            referencedColumns: ["id"]
          },
        ]
      }
      t_work_order_bulk: {
        Row: {
          batch_seq: number
          bulk_code: string
          campaign_no: string
          created_at: string
          fg_id: string | null
          id: string
          mixer_id: string | null
          planned_kg: number
          so_id: string | null
          status: string
          updated_at: string
          wo_no: string
        }
        ComputedFields: never
        Insert: {
          batch_seq?: number
          bulk_code?: string
          campaign_no?: string
          created_at?: string
          fg_id?: string | null
          id: string
          mixer_id?: string | null
          planned_kg?: number
          so_id?: string | null
          status?: string
          updated_at?: string
          wo_no?: string
        }
        Update: {
          batch_seq?: number
          bulk_code?: string
          campaign_no?: string
          created_at?: string
          fg_id?: string | null
          id?: string
          mixer_id?: string | null
          planned_kg?: number
          so_id?: string | null
          status?: string
          updated_at?: string
          wo_no?: string
        }
        Relationships: [
          {
            foreignKeyName: "t_work_order_bulk_fg_id_fkey"
            columns: ["fg_id"]
            isOneToOne: false
            referencedRelation: "fg_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_work_order_bulk_mixer_id_fkey"
            columns: ["mixer_id"]
            isOneToOne: false
            referencedRelation: "m_mixer"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_work_order_bulk_so_id_fkey"
            columns: ["so_id"]
            isOneToOne: false
            referencedRelation: "t_sales_order"
            referencedColumns: ["id"]
          },
        ]
      }
      t_work_order_pack: {
        Row: {
          actual_yield: number
          bulk_code: string
          bulk_wo_id: string | null
          campaign_no: string
          created_at: string
          done_at: string
          fg_id: string | null
          id: string
          labor_hours: number
          machine_hours: number
          note: string
          output_unit: string
          rejects: number
          rendemen_pct: number
          so_id: string | null
          started_at: string
          status: string
          theoretical_output: number
          updated_at: string
          variance_remark: string
          wo_no: string
        }
        ComputedFields: never
        Insert: {
          actual_yield?: number
          bulk_code?: string
          bulk_wo_id?: string | null
          campaign_no?: string
          created_at?: string
          done_at?: string
          fg_id?: string | null
          id: string
          labor_hours?: number
          machine_hours?: number
          note?: string
          output_unit?: string
          rejects?: number
          rendemen_pct?: number
          so_id?: string | null
          started_at?: string
          status?: string
          theoretical_output?: number
          updated_at?: string
          variance_remark?: string
          wo_no?: string
        }
        Update: {
          actual_yield?: number
          bulk_code?: string
          bulk_wo_id?: string | null
          campaign_no?: string
          created_at?: string
          done_at?: string
          fg_id?: string | null
          id?: string
          labor_hours?: number
          machine_hours?: number
          note?: string
          output_unit?: string
          rejects?: number
          rendemen_pct?: number
          so_id?: string | null
          started_at?: string
          status?: string
          theoretical_output?: number
          updated_at?: string
          variance_remark?: string
          wo_no?: string
        }
        Relationships: [
          {
            foreignKeyName: "t_work_order_pack_bulk_wo_id_fkey"
            columns: ["bulk_wo_id"]
            isOneToOne: false
            referencedRelation: "t_work_order_bulk"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_work_order_pack_fg_id_fkey"
            columns: ["fg_id"]
            isOneToOne: false
            referencedRelation: "fg_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "t_work_order_pack_so_id_fkey"
            columns: ["so_id"]
            isOneToOne: false
            referencedRelation: "t_sales_order"
            referencedColumns: ["id"]
          },
        ]
      }
      user_permissions: {
        Row: {
          level: string
          perm_key: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          level: string
          perm_key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          level?: string
          perm_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_permissions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_audit_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_prune_audit: { Args: { cutoff: string }; Returns: number }
      audit_entity_perm_key: { Args: { entity: string }; Returns: string }
      auth_role: { Args: Record<PropertyKey, never>; Returns: string }
      can_view: { Args: { p_key: string }; Returns: boolean }
      can_view_material: { Args: { cat: string }; Returns: boolean }
      can_write: { Args: { p_key: string }; Returns: boolean }
      can_write_material: { Args: { cat: string }; Returns: boolean }
      effective_perm: { Args: { p_key: string }; Returns: string }
      material_perm_key: { Args: { cat: string }; Returns: string }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
