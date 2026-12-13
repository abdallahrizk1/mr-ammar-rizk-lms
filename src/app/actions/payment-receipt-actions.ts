'use server';

import { requireAuthenticatedCaller, checkPersistentRateLimit } from '@/lib/server/admin-auth-guard';
import { validateUploadedImageFile } from '@/lib/server/image-security';
import { hasR2ServerConfig, uploadBufferToR2, deleteObjectFromR2 } from '@/lib/server/r2-presign';
import { createAdminClient } from '@/lib/server/supabase-admin';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { normalizeDigits, normalizePhoneNumber } from '@/lib/utils/input-normalizer';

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
    if (!(await checkPersistentRateLimit(`submit_receipt:${user.id}`, 10, 10 * 60 * 1000))) {
      return { success: false, error: 'تم تجاوز حد إرسال الإيصالات مؤقتاً، يرجى الانتظار قليلاً' };
    }

    const courseId = String(formData.get('courseId') || '').trim();
    const paymentMethod = String(formData.get('paymentMethod') || 'vodafone_cash').trim();
    const senderPhone = normalizePhoneNumber(String(formData.get('senderPhone') || ''));
    const referenceNumber = normalizeDigits(String(formData.get('referenceNumber') || ''))
      .replace(/\s+/g, '')
      .trim()
      .toUpperCase();
    const file = formData.get('file');

    if (!UUID_RE.test(courseId)) return { success: false, error: 'معرّف الكورس غير صالح' };
    if (paymentMethod !== 'vodafone_cash' && paymentMethod !== 'instapay') {
      return { success: false, error: 'طريقة الدفع غير صالحة' };
    }
    if (!/^01[0125]\d{8}$/.test(senderPhone)) {
      return { success: false, error: 'يرجى إدخال رقم هاتف مصري صحيح مكون من 11 رقماً' };
    }
    if (referenceNumber.length < 3 || referenceNumber.length > 60) {
      return { success: false, error: 'يرجى إدخال الرقم المرجعي للعملية بشكل صحيح (3 أحرف على الأقل)' };
    }
    if (!(file instanceof File)) {
      return { success: false, error: 'يرجى رفع صورة إيصال التحويل لتأكيد العملية' };
    }

    const verified = await validateUploadedImageFile(file);
    if (!hasR2ServerConfig()) {
      return {
        success: false,
        error: '⚠️ خدمة التخزين السحابي (Cloudflare R2) غير مهيأة بالسيرفر. يرجى تزويد مفاتيح R2 في .env.local لإتمام رفع الإيصال.',
      };
    }

    const adminClient = createAdminClient();
    const { data: courseRow } = await adminClient
      .from('courses')
      .select('id, price, is_free, is_published, deleted_at')
      .eq('id', courseId)
      .maybeSingle();

    if (!courseRow || courseRow.deleted_at || !courseRow.is_published) {
      return { success: false, error: 'هذا الكورس غير متاح للاشتراك حالياً' };
    }
    if (courseRow.is_free || Number(courseRow.price || 0) <= 0) {
      return { success: false, error: 'هذا الكورس مجاني ويمكنك تفعيله مباشرة بدون رفع إيصال' };
    }

    const { data: existingRef } = await adminClient
      .from('payment_receipts')
      .select('id')
      .eq('reference_number', referenceNumber)
      .maybeSingle();
    if (existingRef?.id) {
      return { success: false, error: 'تم تسجيل هذا الرقم المرجعي مسبقاً، يرجى التأكد من بيانات الإيصال' };
    }

    const objectKey = `receipts/${user.id}/${crypto.randomUUID()}.${verified.ext}`;
    const uploaded = await uploadBufferToR2({
      objectKey,
      body: verified.buffer,
      contentType: verified.contentType,
      cacheControl: 'private, max-age=31536000, immutable',
    });
    uploadedKey = uploaded.objectKey;

    const supabase = await createServerSupabase();
    const { data: inserted, error: insertErr } = await supabase
      .from('payment_receipts')
      .insert({
        student_id: user.id,
        course_id: courseId,
        amount: Number(courseRow.price),
        payment_method: paymentMethod,
        sender_phone: senderPhone,
        reference_number: referenceNumber,
        receipt_image_r2_path: uploadedKey,
        file_size_bytes: verified.buffer.byteLength,
      })
      .select('id, grant_instant_access')
      .single();

    if (insertErr) {
      await deleteObjectFromR2(uploadedKey);
      uploadedKey = null;
      const isDup = insertErr.message?.includes('uq_payment_receipts_reference_number') || insertErr.code === '23505';
      const strippedMsg = (insertErr.message || '').replace(/^[A-Z0-9_]+:\s*/, '').trim();
      const cleanedMsg = isDup
        ? 'تم تسجيل هذا الرقم المرجعي مسبقاً، يرجى التأكد من بيانات الإيصال'
        : (/[\u0600-\u06FF]/.test(strippedMsg) ? strippedMsg : 'حدث خطأ أثناء تسجيل الإيصال، يرجى المحاولة لاحقاً');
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
