
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "admin_audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"details": NonNullable<Json>,"id": number,"target": string,"target_kind": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"id"?: never,"target": string,"target_kind": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"id"?: never,"target"?: string,"target_kind"?: string
                  }
                  Relationships: [
                    
                  ]
                },"art_styles": {
                  Row: {
                    "created_at": string,"description": string,"id": string,"is_active": boolean,"name": string,"palette": NonNullable<Json>,"region": string,"slug": string,"sort_order": number,"tools": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string,"id"?: string,"is_active"?: boolean,"name": string,"palette"?: NonNullable<Json>,"region": string,"slug": string,"sort_order"?: number,"tools"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"palette"?: NonNullable<Json>,"region"?: string,"slug"?: string,"sort_order"?: number,"tools"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"artworks": {
                  Row: {
                    "created_at": string,"final_path": string | null,"id": string,"outline_path": string | null,"paint_seconds": number,"persona_id": string | null,"photo_id": string | null,"preview_path": string | null,"regions_path": string | null,"relationship": string | null,"status": Database["public"]['Enums']["artwork_status"],"stroke_count": number,"stroke_log_path": string | null,"style_id": string | null,"subject_name": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"final_path"?: string | null,"id"?: string,"outline_path"?: string | null,"paint_seconds"?: number,"persona_id"?: string | null,"photo_id"?: string | null,"preview_path"?: string | null,"regions_path"?: string | null,"relationship"?: string | null,"status"?: Database["public"]['Enums']["artwork_status"],"stroke_count"?: number,"stroke_log_path"?: string | null,"style_id"?: string | null,"subject_name"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"final_path"?: string | null,"id"?: string,"outline_path"?: string | null,"paint_seconds"?: number,"persona_id"?: string | null,"photo_id"?: string | null,"preview_path"?: string | null,"regions_path"?: string | null,"relationship"?: string | null,"status"?: Database["public"]['Enums']["artwork_status"],"stroke_count"?: number,"stroke_log_path"?: string | null,"style_id"?: string | null,"subject_name"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "artworks_persona_id_fkey"
      columns: ["persona_id"]
isOneToOne: false
      referencedRelation: "personas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "artworks_photo_id_fkey"
      columns: ["photo_id"]
isOneToOne: false
      referencedRelation: "photos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "artworks_style_id_fkey"
      columns: ["style_id"]
isOneToOne: false
      referencedRelation: "art_styles"
      referencedColumns: ["id"]
    }
                  ]
                },"consents": {
                  Row: {
                    "created_at": string,"granted_at": string,"id": string,"kind": Database["public"]['Enums']["consent_kind"],"revoked_at": string | null,"updated_at": string,"user_agent": string | null,"user_id": string,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"granted_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["consent_kind"],"revoked_at"?: string | null,"updated_at"?: string,"user_agent"?: string | null,"user_id"?: string,"version": string
                  }
                  Update: {
                    "created_at"?: string,"granted_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["consent_kind"],"revoked_at"?: string | null,"updated_at"?: string,"user_agent"?: string | null,"user_id"?: string,"version"?: string
                  }
                  Relationships: [
                    
                  ]
                },"events": {
                  Row: {
                    "anon_id": string | null,"created_at": string,"id": number,"name": string,"props": NonNullable<Json>,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "anon_id"?: string | null,"created_at"?: string,"id"?: number,"name": string,"props"?: NonNullable<Json>,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "anon_id"?: string | null,"created_at"?: string,"id"?: number,"name"?: string,"props"?: NonNullable<Json>,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"gifts": {
                  Row: {
                    "artwork_id": string,"created_at": string,"first_opened_at": string | null,"id": string,"message": string | null,"open_count": number,"paid_at": string | null,"pending_reply_to_gift_id": string | null,"recipient_name": string,"reply_to_gift_id": string | null,"revoked_at": string | null,"sender_id": string,"sender_name": string,"sent_at": string | null,"share_slug": string | null,"status": Database["public"]['Enums']["gift_status"],"updated_at": string,"voice_note_path": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "artwork_id": string,"created_at"?: string,"first_opened_at"?: string | null,"id"?: string,"message"?: string | null,"open_count"?: number,"paid_at"?: string | null,"pending_reply_to_gift_id"?: string | null,"recipient_name": string,"reply_to_gift_id"?: string | null,"revoked_at"?: string | null,"sender_id"?: string,"sender_name": string,"sent_at"?: string | null,"share_slug"?: string | null,"status"?: Database["public"]['Enums']["gift_status"],"updated_at"?: string,"voice_note_path"?: string | null
                  }
                  Update: {
                    "artwork_id"?: string,"created_at"?: string,"first_opened_at"?: string | null,"id"?: string,"message"?: string | null,"open_count"?: number,"paid_at"?: string | null,"pending_reply_to_gift_id"?: string | null,"recipient_name"?: string,"reply_to_gift_id"?: string | null,"revoked_at"?: string | null,"sender_id"?: string,"sender_name"?: string,"sent_at"?: string | null,"share_slug"?: string | null,"status"?: Database["public"]['Enums']["gift_status"],"updated_at"?: string,"voice_note_path"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "gifts_artwork_id_fkey"
      columns: ["artwork_id"]
isOneToOne: true
      referencedRelation: "artworks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gifts_pending_reply_to_gift_id_fkey"
      columns: ["pending_reply_to_gift_id"]
isOneToOne: false
      referencedRelation: "gifts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gifts_reply_to_gift_id_fkey"
      columns: ["reply_to_gift_id"]
isOneToOne: false
      referencedRelation: "gifts"
      referencedColumns: ["id"]
    }
                  ]
                },"kit_versions": {
                  Row: {
                    "assets": NonNullable<Json>,"compiled": NonNullable<Json>,"created_at": string,"created_by": string | null,"id": string,"kit_json": NonNullable<Json>,"published_at": string | null,"source": string,"status": string,"style_id": string,"updated_at": string,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assets"?: NonNullable<Json>,"compiled": NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"id"?: string,"kit_json": NonNullable<Json>,"published_at"?: string | null,"source": string,"status"?: string,"style_id": string,"updated_at"?: string,"version": string
                  }
                  Update: {
                    "assets"?: NonNullable<Json>,"compiled"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"id"?: string,"kit_json"?: NonNullable<Json>,"published_at"?: string | null,"source"?: string,"status"?: string,"style_id"?: string,"updated_at"?: string,"version"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "kit_versions_style_id_fkey"
      columns: ["style_id"]
isOneToOne: false
      referencedRelation: "art_styles"
      referencedColumns: ["id"]
    }
                  ]
                },"likeness_answers": {
                  Row: {
                    "answered_at": string | null,"caricature_factor": number,"choices": (string)[],"chosen_index": number | null,"correct_index": number,"created_at": string,"id": string,"is_correct": boolean | null,"respondent_hash": string,"test_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answered_at"?: string | null,"caricature_factor": number,"choices": (string)[],"chosen_index"?: number | null,"correct_index": number,"created_at"?: string,"id"?: string,"is_correct"?: never,"respondent_hash": string,"test_id": string,"updated_at"?: string
                  }
                  Update: {
                    "answered_at"?: string | null,"caricature_factor"?: number,"choices"?: (string)[],"chosen_index"?: number | null,"correct_index"?: number,"created_at"?: string,"id"?: string,"is_correct"?: never,"respondent_hash"?: string,"test_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "likeness_answers_test_id_fkey"
      columns: ["test_id"]
isOneToOne: false
      referencedRelation: "likeness_tests"
      referencedColumns: ["id"]
    }
                  ]
                },"likeness_renders": {
                  Row: {
                    "caricature_factor": number,"created_at": string,"engine_version": string,"id": string,"outline_path": string,"shape": NonNullable<Json>,"subject_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "caricature_factor": number,"created_at"?: string,"engine_version": string,"id"?: string,"outline_path": string,"shape"?: NonNullable<Json>,"subject_id": string,"updated_at"?: string
                  }
                  Update: {
                    "caricature_factor"?: number,"created_at"?: string,"engine_version"?: string,"id"?: string,"outline_path"?: string,"shape"?: NonNullable<Json>,"subject_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "likeness_renders_subject_id_fkey"
      columns: ["subject_id"]
isOneToOne: false
      referencedRelation: "likeness_subjects"
      referencedColumns: ["id"]
    }
                  ]
                },"likeness_studies": {
                  Row: {
                    "closed_at": string | null,"created_at": string,"created_by": string,"id": string,"name": string,"status": Database["public"]['Enums']["likeness_study_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "closed_at"?: string | null,"created_at"?: string,"created_by": string,"id"?: string,"name": string,"status"?: Database["public"]['Enums']["likeness_study_status"],"updated_at"?: string
                  }
                  Update: {
                    "closed_at"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"name"?: string,"status"?: Database["public"]['Enums']["likeness_study_status"],"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"likeness_subjects": {
                  Row: {
                    "age_band": string,"consent_collected_by": string,"consent_given_at": string,"consent_method": string,"consent_version": string,"created_at": string,"gender_band": string,"id": string,"label": string,"outlines_deleted_at": string | null,"study_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "age_band": string,"consent_collected_by": string,"consent_given_at": string,"consent_method": string,"consent_version": string,"created_at"?: string,"gender_band": string,"id"?: string,"label": string,"outlines_deleted_at"?: string | null,"study_id": string,"updated_at"?: string
                  }
                  Update: {
                    "age_band"?: string,"consent_collected_by"?: string,"consent_given_at"?: string,"consent_method"?: string,"consent_version"?: string,"created_at"?: string,"gender_band"?: string,"id"?: string,"label"?: string,"outlines_deleted_at"?: string | null,"study_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "likeness_subjects_study_id_fkey"
      columns: ["study_id"]
isOneToOne: false
      referencedRelation: "likeness_studies"
      referencedColumns: ["id"]
    }
                  ]
                },"likeness_tests": {
                  Row: {
                    "created_at": string,"expires_at": string,"id": string,"prompt_label": string,"study_id": string,"subject_id": string,"token": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at": string,"id"?: string,"prompt_label": string,"study_id": string,"subject_id": string,"token": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"id"?: string,"prompt_label"?: string,"study_id"?: string,"subject_id"?: string,"token"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "likeness_tests_study_id_fkey"
      columns: ["study_id"]
isOneToOne: false
      referencedRelation: "likeness_studies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "likeness_tests_subject_id_fkey"
      columns: ["subject_id"]
isOneToOne: false
      referencedRelation: "likeness_subjects"
      referencedColumns: ["id"]
    }
                  ]
                },"moderation_decisions": {
                  Row: {
                    "artwork_id": string,"checker": string,"created_at": string,"file_sha256": string,"id": string,"model_version": string,"scores": NonNullable<Json>,"updated_at": string,"user_id": string | null,"verdict": string
                  }
                  ComputedFields: never
                  Insert: {
                    "artwork_id": string,"checker": string,"created_at"?: string,"file_sha256": string,"id"?: string,"model_version": string,"scores"?: NonNullable<Json>,"updated_at"?: string,"user_id"?: string | null,"verdict": string
                  }
                  Update: {
                    "artwork_id"?: string,"checker"?: string,"created_at"?: string,"file_sha256"?: string,"id"?: string,"model_version"?: string,"scores"?: NonNullable<Json>,"updated_at"?: string,"user_id"?: string | null,"verdict"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "moderation_decisions_artwork_id_fkey"
      columns: ["artwork_id"]
isOneToOne: false
      referencedRelation: "artworks"
      referencedColumns: ["id"]
    }
                  ]
                },"outline_runs": {
                  Row: {
                    "accepted": boolean | null,"artwork_id": string,"caricature_factor": number | null,"created_at": string,"detail": number | null,"device_class": string | null,"duration_ms": number | null,"engine": string,"engine_version": string,"id": string,"persona_slug": string | null,"style_slug": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted"?: boolean | null,"artwork_id": string,"caricature_factor"?: number | null,"created_at"?: string,"detail"?: number | null,"device_class"?: string | null,"duration_ms"?: number | null,"engine"?: string,"engine_version": string,"id"?: string,"persona_slug"?: string | null,"style_slug": string,"updated_at"?: string
                  }
                  Update: {
                    "accepted"?: boolean | null,"artwork_id"?: string,"caricature_factor"?: number | null,"created_at"?: string,"detail"?: number | null,"device_class"?: string | null,"duration_ms"?: number | null,"engine"?: string,"engine_version"?: string,"id"?: string,"persona_slug"?: string | null,"style_slug"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "outline_runs_artwork_id_fkey"
      columns: ["artwork_id"]
isOneToOne: false
      referencedRelation: "artworks"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount_paise": number,"created_at": string,"currency": string,"failure_code": string | null,"failure_reason": string | null,"gift_id": string | null,"id": string,"provider": string,"provider_order_id": string,"provider_payment_id": string | null,"provider_refund_id": string | null,"raw_event": Json | null,"refunded_at": string | null,"status": Database["public"]['Enums']["payment_status"],"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"created_at"?: string,"currency"?: string,"failure_code"?: string | null,"failure_reason"?: string | null,"gift_id"?: string | null,"id"?: string,"provider"?: string,"provider_order_id": string,"provider_payment_id"?: string | null,"provider_refund_id"?: string | null,"raw_event"?: Json | null,"refunded_at"?: string | null,"status"?: Database["public"]['Enums']["payment_status"],"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "amount_paise"?: number,"created_at"?: string,"currency"?: string,"failure_code"?: string | null,"failure_reason"?: string | null,"gift_id"?: string | null,"id"?: string,"provider"?: string,"provider_order_id"?: string,"provider_payment_id"?: string | null,"provider_refund_id"?: string | null,"raw_event"?: Json | null,"refunded_at"?: string | null,"status"?: Database["public"]['Enums']["payment_status"],"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_gift_id_fkey"
      columns: ["gift_id"]
isOneToOne: false
      referencedRelation: "gifts"
      referencedColumns: ["id"]
    }
                  ]
                },"persona_versions": {
                  Row: {
                    "assets": NonNullable<Json>,"created_at": string,"created_by": string | null,"id": string,"persona_id": string,"persona_json": NonNullable<Json>,"published_at": string | null,"source": string,"status": string,"templates": NonNullable<Json>,"updated_at": string,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assets"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"id"?: string,"persona_id": string,"persona_json": NonNullable<Json>,"published_at"?: string | null,"source": string,"status"?: string,"templates": NonNullable<Json>,"updated_at"?: string,"version": string
                  }
                  Update: {
                    "assets"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"id"?: string,"persona_id"?: string,"persona_json"?: NonNullable<Json>,"published_at"?: string | null,"source"?: string,"status"?: string,"templates"?: NonNullable<Json>,"updated_at"?: string,"version"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "persona_versions_persona_id_fkey"
      columns: ["persona_id"]
isOneToOne: false
      referencedRelation: "personas"
      referencedColumns: ["id"]
    }
                  ]
                },"personas": {
                  Row: {
                    "category": Database["public"]['Enums']["persona_category"],"compatible_style_slugs": (string)[],"created_at": string,"description": string,"exclude_style_slugs": (string)[],"face_slot": NonNullable<Json>,"hair": string,"id": string,"is_active": boolean,"name": string,"relationships": (string)[],"slug": string,"sort_order": number,"template_path": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category": Database["public"]['Enums']["persona_category"],"compatible_style_slugs"?: (string)[],"created_at"?: string,"description"?: string,"exclude_style_slugs"?: (string)[],"face_slot": NonNullable<Json>,"hair"?: string,"id"?: string,"is_active"?: boolean,"name": string,"relationships"?: (string)[],"slug": string,"sort_order"?: number,"template_path": string,"updated_at"?: string
                  }
                  Update: {
                    "category"?: Database["public"]['Enums']["persona_category"],"compatible_style_slugs"?: (string)[],"created_at"?: string,"description"?: string,"exclude_style_slugs"?: (string)[],"face_slot"?: NonNullable<Json>,"hair"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"relationships"?: (string)[],"slug"?: string,"sort_order"?: number,"template_path"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"photos": {
                  Row: {
                    "created_at": string,"face_box": Json | null,"height": number,"id": string,"quality": Json | null,"updated_at": string,"user_id": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"face_box"?: Json | null,"height": number,"id"?: string,"quality"?: Json | null,"updated_at"?: string,"user_id"?: string,"width": number
                  }
                  Update: {
                    "created_at"?: string,"face_box"?: Json | null,"height"?: number,"id"?: string,"quality"?: Json | null,"updated_at"?: string,"user_id"?: string,"width"?: number
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"display_name": string | null,"id": string,"is_adult_confirmed": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name"?: string | null,"id": string,"is_adult_confirmed"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string | null,"id"?: string,"is_adult_confirmed"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"rate_limit_hits": {
                  Row: {
                    "count": number,"key": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count"?: number,"key": string,"window_start": string
                  }
                  Update: {
                    "count"?: number,"key"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reports": {
                  Row: {
                    "created_at": string,"details": string | null,"gift_id": string,"id": string,"reason": string,"reporter_id": string | null,"status": Database["public"]['Enums']["report_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"details"?: string | null,"gift_id": string,"id"?: string,"reason": string,"reporter_id"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"details"?: string | null,"gift_id"?: string,"id"?: string,"reason"?: string,"reporter_id"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_gift_id_fkey"
      columns: ["gift_id"]
isOneToOne: false
      referencedRelation: "gifts"
      referencedColumns: ["id"]
    }
                  ]
                },"webhook_events": {
                  Row: {
                    "created_at": string,"event_id": string,"event_type": string | null,"id": string,"outcome": string | null,"payload": NonNullable<Json>,"processed_at": string | null,"provider": string,"received_at": string,"source": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"event_type"?: string | null,"id"?: string,"outcome"?: string | null,"payload": NonNullable<Json>,"processed_at"?: string | null,"provider": string,"received_at"?: string,"source"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"event_type"?: string | null,"id"?: string,"outcome"?: string | null,"payload"?: NonNullable<Json>,"processed_at"?: string | null,"provider"?: string,"received_at"?: string,"source"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "apply_payment_event":
{ Args: { "p_amount": number,"p_currency": string,"p_error_code": string,"p_error_reason": string,"p_event_id": string,"p_event_type": string,"p_order_id": string,"p_payload": Json,"p_payment_id": string,"p_refund_id": string,"p_source": string }; Returns: string
                           },
"create_artwork_draft":
{ Args: { "p_artwork_id": string,"p_consent_version": string,"p_face_box": Json,"p_height": number,"p_quality": Json,"p_relationship": string,"p_subject_name": string,"p_width": number }; Returns: string
                           },
"create_gift_draft":
{ Args: { "p_artwork_id": string,"p_message": string,"p_recipient_name": string,"p_reply_slug": string,"p_sender_name": string }; Returns: {
              "gift_id": string,"share_slug": string,"status": Database["public"]['Enums']["gift_status"]
            }[]
                           },
"delete_stale_draft_artworks":
{ Args: { "artwork_ids": (string)[],"cutoff": string }; Returns: string[]
                           },
"find_stale_draft_artworks":
{ Args: { "cutoff": string,"max_rows"?: number }; Returns: {
              "final_path": string,"id": string,"outline_path": string,"preview_path": string,"regions_path": string,"stroke_log_path": string,"user_id": string
            }[]
                           },
"invoke_reconcile_payments":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"likeness_hit_rates":
{ Args: { "p_study_id": string }; Returns: {
              "answers": number,"caricature_factor": number,"ci_high": number,"ci_low": number,"hits": number,"rate": number
            }[]
                           },
"mark_gift_shared":
{ Args: { "p_gift_id": string }; Returns: Database["public"]['Enums']["gift_status"]
                           },
"rate_limit_consume":
{ Args: { "p_key": string,"p_limit": number,"p_window_seconds": number }; Returns: {
              "allowed": boolean,"remaining": number,"reset_at": string
            }[]
                           },
"record_gift_open":
{ Args: { "p_slug": string }; Returns: boolean
                           },
"revoke_my_gift":
{ Args: { "p_gift_id": string }; Returns: Database["public"]['Enums']["gift_status"]
                           }
          }
          Enums: {
            "artwork_status": "draft"|"outline_pending"|"outline_ready"|"painting"|"completed","consent_kind": "terms"|"privacy"|"photo_permission"|"whatsapp_optin"|"marketing"|"age_18_plus","gift_status": "draft"|"awaiting_payment"|"paid"|"sent"|"opened"|"revoked","likeness_study_status": "open"|"closed","payment_status": "created"|"authorized"|"captured"|"failed"|"refunded","persona_category": "couple"|"family"|"fun","report_status": "open"|"actioned"|"dismissed"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "artwork_status": ["draft", "outline_pending", "outline_ready", "painting", "completed"],"consent_kind": ["terms", "privacy", "photo_permission", "whatsapp_optin", "marketing", "age_18_plus"],"gift_status": ["draft", "awaiting_payment", "paid", "sent", "opened", "revoked"],"likeness_study_status": ["open", "closed"],"payment_status": ["created", "authorized", "captured", "failed", "refunded"],"persona_category": ["couple", "family", "fun"],"report_status": ["open", "actioned", "dismissed"]
          }
        }
} as const
