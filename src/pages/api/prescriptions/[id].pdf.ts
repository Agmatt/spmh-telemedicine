import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export const prerender = false;
const SUPABASE_URL = import.meta.env.PUBLIC_SUPABASE_URL;
const SERVICE_KEY = import.meta.env.SUPABASE_SERVICE_ROLE_KEY;

export const GET: APIRoute = async ({ request, params }) => {
  try {
    const { id } = params;
    if (!id) return new Response('Missing ID', { status: 400 });

    const authHeader = request.headers.get('authorization') || '';
    const jwt = authHeader.replace(/^Bearer\s+/i, '');
    if (!jwt) return new Response('Unauthorized', { status: 401 });

    const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });
    const {
      data: { user },
    } = await supabase.auth.getUser(jwt);
    if (!user) return new Response('Unauthorized', { status: 401 });

    // Fetch prescription with related data
    const { data: rx, error } = await supabase
      .from('prescriptions')
      .select(
        `
        id, issued_at,
        patients(profiles(full_name, phone)),
        doctors(license_number, specialties(name), profiles(full_name)),
        prescription_items(drug_name, dosage, frequency, duration, instructions),
        consultations(appointments(scheduled_at))
      `,
      )
      .eq('id', id)
      .single();

    if (error || !rx)
      return new Response('Prescription not found', { status: 404 });

    // Security check: Ensure the requester is the patient or the doctor
    const patientUserId = rx.patients?.profiles?.id;
    const doctorUserId = rx.doctors?.profiles?.id;
    const isAdmin =
      user.app_metadata?.role === 'admin' ||
      user.app_metadata?.role === 'Superadmin';

    if (user.id !== patientUserId && user.id !== doctorUserId && !isAdmin) {
      return new Response('Forbidden', { status: 403 });
    }

    // --- Generate PDF ---
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([595.28, 841.89]); // A4 Size
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const { width, height } = page.getSize();

    const drawText = (
      text: string,
      x: number,
      y: number,
      size = 12,
      isBold = false,
      color = rgb(0, 0, 0),
    ) => {
      page.drawText(text, {
        x,
        y,
        size,
        font: isBold ? fontBold : font,
        color,
      });
    };

    // Header
    drawText(
      "ST. PAUL'S MISSION HOSPITAL",
      50,
      height - 60,
      20,
      true,
      rgb(0.07, 0.32, 0.55),
    ); // Primary Blue
    drawText(
      'P.O. Box 426, Homa Bay, Kenya | +254 111 817447',
      50,
      height - 80,
      10,
    );
    drawText('TELEMEDICINE E-PRESCRIPTION', 50, height - 120, 14, true);

    // Doctor & Patient Info
    drawText(
      `Date: ${new Date(rx.issued_at).toLocaleDateString('en-KE')}`,
      50,
      height - 150,
      10,
    );
    drawText(
      `Patient: ${rx.patients?.profiles?.full_name || 'Patient'}`,
      50,
      height - 170,
      10,
    );
    drawText(
      `Phone: ${rx.patients?.profiles?.phone || '—'}`,
      50,
      height - 185,
      10,
    );

    drawText(
      `Prescribed by: Dr. ${rx.doctors?.profiles?.full_name || 'SPMH Clinician'}`,
      350,
      height - 150,
      10,
    );
    drawText(
      `License: ${rx.doctors?.license_number || 'Pending'}`,
      350,
      height - 170,
      10,
    );
    drawText(
      `Specialty: ${rx.doctors?.specialties?.name || 'General'}`,
      350,
      height - 185,
      10,
    );

    // Divider
    page.drawLine({
      start: { x: 50, y: height - 205 },
      end: { x: width - 50, y: height - 205 },
      thickness: 1,
      color: rgb(0.8, 0.8, 0.8),
    });

    // Table Header
    let y = height - 230;
    drawText('MEDICATION', 50, y, 10, true);
    drawText('DOSAGE', 250, y, 10, true);
    drawText('FREQUENCY', 370, y, 10, true);
    drawText('DURATION', 480, y, 10, true);

    page.drawLine({
      start: { x: 50, y: y - 5 },
      end: { x: width - 50, y: y - 5 },
      thickness: 0.5,
      color: rgb(0.8, 0.8, 0.8),
    });
    y -= 25;

    // Table Body
    const items = rx.prescription_items || [];
    items.forEach((item: any) => {
      drawText(item.drug_name, 50, y, 10, true);
      drawText(item.dosage, 250, y, 10);
      drawText(item.frequency, 370, y, 10);
      drawText(item.duration || '—', 480, y, 10);
      y -= 20;

      if (item.instructions) {
        drawText(
          `Note: ${item.instructions}`,
          50,
          y,
          9,
          false,
          rgb(0.4, 0.4, 0.4),
        );
        y -= 15;
      }
      y -= 10;
    });

    // Footer
    drawText(
      'This is a computer-generated prescription. Valid without a physical signature.',
      50,
      80,
      9,
      false,
      rgb(0.5, 0.5, 0.5),
    );
    drawText(
      "St. Paul's Mission Hospital - Healing Hands, Caring Hearts",
      50,
      65,
      9,
      false,
      rgb(0.7, 0.6, 0.3),
    );

    const pdfBytes = await pdfDoc.save();

    return new Response(pdfBytes, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="SPMH-Prescription-${rx.id.slice(0, 8)}.pdf"`,
      },
    });
  } catch (e: any) {
    console.error('PDF Error:', e.message);
    return new Response('Internal server error', { status: 500 });
  }
};
