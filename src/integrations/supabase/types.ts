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
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      hourly_logs: {
        Row: {
          category: string
          created_at: string
          end_time: string | null
          hour_slot: number
          id: string
          log_date: string
          project: string
          start_time: string | null
          status: string
          task: string
          user_id: string
        }
        Insert: {
          category?: string
          created_at?: string
          end_time?: string | null
          hour_slot: number
          id?: string
          log_date?: string
          project?: string
          start_time?: string | null
          status?: string
          task: string
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          end_time?: string | null
          hour_slot?: number
          id?: string
          log_date?: string
          project?: string
          start_time?: string | null
          status?: string
          task?: string
          user_id?: string
        }
        Relationships: []
      }
      leave_requests: {
        Row: {
          created_at: string
          end_date: string
          id: string
          leave_type: string
          reason: string
          start_date: string
          status: string
          updated_at: string
          user_id: string
          reviewed_by: string | null
          reviewed_at: string | null
          reviewer_note: string | null
        }
        Insert: {
          created_at?: string
          end_date: string
          id?: string
          leave_type?: string
          reason?: string
          start_date: string
          status?: string
          updated_at?: string
          user_id: string
          reviewed_by?: string | null
          reviewed_at?: string | null
          reviewer_note?: string | null
        }
        Update: {
          created_at?: string
          end_date?: string
          id?: string
          leave_type?: string
          reason?: string
          start_date?: string
          status?: string
          updated_at?: string
          user_id?: string
          reviewed_by?: string | null
          reviewed_at?: string | null
          reviewer_note?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          department: string | null
          email: string | null
          full_name: string
          hourly_rate: number
          id: string
          is_active: boolean
          job_title: string | null
          staff_section: string
          can_manage_projects?: boolean
          updated_at: string
        }
        Insert: {
          created_at?: string
          department?: string | null
          email?: string | null
          full_name?: string
          hourly_rate?: number
          id: string
          is_active?: boolean
          job_title?: string | null
          staff_section?: string
          can_manage_projects?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          department?: string | null
          email?: string | null
          full_name?: string
          hourly_rate?: number
          id?: string
          is_active?: boolean
          job_title?: string | null
          staff_section?: string
          can_manage_projects?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      shifts: {
        Row: {
          clock_in: string
          clock_out: string | null
          created_at: string
          id: string
          note: string | null
          user_id: string
        }
        Insert: {
          clock_in?: string
          clock_out?: string | null
          created_at?: string
          id?: string
          note?: string | null
          user_id: string
        }
        Update: {
          clock_in?: string
          clock_out?: string | null
          created_at?: string
          id?: string
          note?: string | null
          user_id?: string
        }
        Relationships: []
      }
      projects: {
        Row: {
          id: string
          name: string
          code: string | null
          description: string | null
          status: string
          assigned_sub_admin_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          code?: string | null
          description?: string | null
          status?: string
          assigned_sub_admin_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          code?: string | null
          description?: string | null
          status?: string
          assigned_sub_admin_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      project_assignments: {
        Row: {
          id: string
          project_id: string
          user_id: string
          assigned_at: string
        }
        Insert: {
          id?: string
          project_id: string
          user_id: string
          assigned_at?: string
        }
        Update: {
          id?: string
          project_id?: string
          user_id?: string
          assigned_at?: string
        }
        Relationships: []
      }
      project_checklist_items: {
        Row: {
          id: string
          project_id: string
          title: string
          position: number
          is_completed: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          project_id: string
          title: string
          position?: number
          is_completed?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          project_id?: string
          title?: string
          position?: number
          is_completed?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      project_sessions: {
        Row: {
          id: string
          user_id: string
          project_id: string
          project_name: string
          session_date: string
          start_time: string
          end_time: string | null
          duration_seconds: number
          status: string
          task_summary: string | null
          daily_ended: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          project_id: string
          project_name: string
          session_date?: string
          start_time?: string
          end_time?: string | null
          duration_seconds?: number
          status?: string
          task_summary?: string | null
          daily_ended?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          project_id?: string
          project_name?: string
          session_date?: string
          start_time?: string
          end_time?: string | null
          duration_seconds?: number
          status?: string
          task_summary?: string | null
          daily_ended?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      employee_salary_structures: {
        Row: {
          id: string
          user_id: string
          monthly_gross: number
          basic_pay: number
          hra: number
          special_allowance: number
          conveyance: number
          pf_deduction: number
          pt_deduction: number
          tds_deduction: number
          other_deductions: number
          custom_notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          monthly_gross?: number
          basic_pay?: number
          hra?: number
          special_allowance?: number
          conveyance?: number
          pf_deduction?: number
          pt_deduction?: number
          tds_deduction?: number
          other_deductions?: number
          custom_notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          monthly_gross?: number
          basic_pay?: number
          hra?: number
          special_allowance?: number
          conveyance?: number
          pf_deduction?: number
          pt_deduction?: number
          tds_deduction?: number
          other_deductions?: number
          custom_notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      payslips: {
        Row: {
          id: string
          user_id: string
          month_year: string
          payout_date: string
          total_working_days: number
          present_days: number
          paid_days: number
          lop_days: number
          lop_deduction: number
          basic_pay: number
          hra: number
          conveyance: number
          special_allowance: number
          bonus: number
          gross_earnings: number
          pf_deduction: number
          pt_deduction: number
          tds_deduction: number
          other_deductions: number
          total_deductions: number
          net_salary: number
          net_salary_words: string | null
          bank_name: string | null
          bank_account: string | null
          bank_ifsc: string | null
          pan: string | null
          uan: string | null
          pf_number: string | null
          status: string
          is_locked: boolean
          generated_by: string | null
          generated_at: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          month_year: string
          payout_date: string
          total_working_days?: number
          present_days?: number
          paid_days?: number
          lop_days?: number
          lop_deduction?: number
          basic_pay?: number
          hra?: number
          conveyance?: number
          special_allowance?: number
          bonus?: number
          gross_earnings?: number
          pf_deduction?: number
          pt_deduction?: number
          tds_deduction?: number
          other_deductions?: number
          total_deductions?: number
          net_salary?: number
          net_salary_words?: string | null
          bank_name?: string | null
          bank_account?: string | null
          bank_ifsc?: string | null
          pan?: string | null
          uan?: string | null
          pf_number?: string | null
          status?: string
          is_locked?: boolean
          generated_by?: string | null
          generated_at?: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          month_year?: string
          payout_date?: string
          total_working_days?: number
          present_days?: number
          paid_days?: number
          lop_days?: number
          lop_deduction?: number
          basic_pay?: number
          hra?: number
          conveyance?: number
          special_allowance?: number
          bonus?: number
          gross_earnings?: number
          pf_deduction?: number
          pt_deduction?: number
          tds_deduction?: number
          other_deductions?: number
          total_deductions?: number
          net_salary?: number
          net_salary_words?: string | null
          bank_name?: string | null
          bank_account?: string | null
          bank_ifsc?: string | null
          pan?: string | null
          uan?: string | null
          pf_number?: string | null
          status?: string
          is_locked?: boolean
          generated_by?: string | null
          generated_at?: string
          created_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "sub_admin" | "employee"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "sub_admin", "employee"],
    },
  },
} as const
