'use server';

import { requireAuthenticatedCaller, checkServerRateLimit } from '@/lib/server/admin-auth-guard';
import { validateUploadedWebpFile } from '@/lib/server/image-security';
import { hasR2ServerConfig, uploadBufferToR2, deleteObjectFromR2 } from '@/lib/server/r2-presign';
import { createAdminClient } from '@/lib/server/supabase-admin';
import { createClient as createServerSupabase } from '@/lib/supabase/server';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SubmitPaymentReceiptResponse {
  success: boolean;
  grantInstantAccess?: boolean;
  error?: string;
}

export async function submitPaymentReceiptAction(formData: FormData): Promise<SubmitPaymentReceiptResponse> {
  let uploadedKey: string | null = null;
  try {
    const { user } = await requireAuthenticatedCaller();
    if (!checkServerRateLimit(`submit_receipt:${user.id}`, 10, 10 * 60 * 1000)) {
      return { success: false, error: 'تم تجاوز حد إرسال الإيصالات مؤقتاً، يرجى الانتظار قليلاً' };
    }

    const courseId = String(formData.get('courseId') || '').trim();
    const paymentMethod = String(formData.get('paymentMethod') || 'vodafone_cash').trim();
    const senderPhone = String(formData.get('senderPhone') || '').trim();
    const referenceNumber = String(formData.get('referenceNumber') || '').trim();
    const coursePrice = Number(formData.get('coursePrice') || 0);
    const file = formData.get('file');

    if (!UUID_RE.test(courseId)) return { success: false, error: 'معرّف الكورس غير صالح' };
    if (paymentMethod !== 'vodafone_cash' && paymentMethod !== 'instapay') return { success: false, error: 'طريقة الدفع غير صالحة' };
    if (!/^01[0125]\d{8}$/.test(senderPhone)) return { success: false, error: 'يرجى إدخال رقم هاتف مصري صحيح مكون من 11 رقماً' };
    if (!referenceNumber || referenceNumber.length > 60) return { success: false, error: 'يرجى إدخال الرقم المرجعي للعملية' };
    if (!(file instanceof File)) return { success: false, error: 'يرجى رفع صورة إيصال التحويل لتأكيد العملية' };

    const verifiedBytes = await validateUploadedWebpFile(file);
    if (!hasR2ServerConfig()) {
      return {
        success: false,
        error: '⚠️ خدمة التخزين السحابي (Cloudflare R2) غير مهيأة بالسيرفر. يرجى تزويد مفاتيح R2 في .env.local لإتمام رفع الإيصال.',
      };
    }

    // Pre-check reference_number uniqueness BEFORE uploading anything to R2 to prevent orphaned files
    const adminClient = createAdminClient();
    const { data: existingRef } = await adminClient
      .from('payment_receipts')
      .select('id')
      .eq('reference_number', referenceNumber)
      .maybeSingle();
    if (existingRef?.id) {
      return { success: false, error: 'تم تسجيل هذا الرقم المرجعي مسبقاً، يرجى التأكد من بيانات الإيصال' };
    }

    const objectKey = `receipts/${user.id}/${crypto.randomUUID()}.webp`;
    const uploaded = await uploadBufferToR2({ objectKey, body: verifiedBytes, contentType: 'image/webp' });
    uploadedKey = uploaded.objectKey;

    const supabase = await createServerSupabase();
    const { data: inserted, error: insertErr } = await supabase
      .from('payment_receipts')
      .insert({
        student_id: user.id,
        course_id: courseId,
        amount: Number.isFinite(coursePrice) ? coursePrice : 0,
        payment_method: paymentMethod,
        sender_phone: senderPhone,
        reference_number: referenceNumber,
        receipt_image_r2_path: uploadedKey,
        file_size_bytes: verifiedBytes.byteLength,
      })
      .select('id, grant_instant_access')
      .single();

    if (insertErr) {
      await deleteObjectFromR2(uploadedKey);
      uploadedKey = null;
      const isDup = insertErr.message?.includes('uq_payment_receipts_reference_number') || insertErr.code === '23505';
      const cleanedMsg = isDup
        ? 'تم تسجيل هذا الرقم المرجعي مسبقاً، يرجى التأكد من بيانات الإيصال'
        : (insertErr.message || 'حدث خطأ أثناء تسجيل الإيصال').replace(/^[A-Z0-9_]+:\s*/, '');
      return { success: false, error: cleanedMsg };
    }

    return { success: true, grantInstantAccess: inserted?.grant_instant_access !== false };
  } catch (err: unknown) {
    if (uploadedKey) await deleteObjectFromR2(uploadedKey);
    return { success: false, error: err instanceof Error ? err.message : 'حدث خطأ أثناء معالجة الطلب' };
  }
}

export async function cleanupOrphanForumUploadAction(fileKey: string): Promise<{ deleted: boolean }> {
  try {
    const { user } = await requireAuthenticatedCaller();
    const clean = String(fileKey || '').trim().replace(/^r2:\/\//i, '').replace(/^\/+/, '');
    if (!clean.startsWith(`forum/${user.id}/`)) return { deleted: false };
    const deleted = await deleteObjectFromR2(clean);
    return { deleted };
  } catch {
    return { deleted: false };
  }
}
