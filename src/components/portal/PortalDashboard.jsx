import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
  fetchMyAppointments,
  formatNairobiDate,
  formatNairobiTime,
} from '../../lib/booking';
import {
  fetchMyAppointments,
  fetchMyPrescriptions,
  formatNairobiDate,
  formatNairobiTime,
} from '../../lib/booking';
import { useIdleLogout } from '../../lib/useIdleLogout';

export default function PortalDashboard() {
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [appointments, setAppointments] = useState([]);
  const [prescriptions, setPrescriptions] = useState([]);
  const [error, setError] = useState(null);

  useIdleLogout();

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) {
        window.location.replace('/auth/login?next=/portal');
        return;
      }
      // GUARD: Kick doctors/staff out of the patient portal
if ((data.session.user.app_metadata?.role ?? 'patient') !== 'patient') {
  window.location.replace('/dashboard');
  return;
}

      try {
        const { data: profile } = await supabase
          .from('profiles')
          .select('full_name')
          .eq('id', data.session.user.id)
          .maybeSingle();
        setName(
          profile?.full_name ??
            data.session.user.email?.split('@')[0] ??
            'there',
        );
        setAppointments(await fetchMyAppointments());
        setPrescriptions(await fetchMyPrescriptions());
      } catch (e) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    });
  }, []);

  if (loading)
    return (
      <div className='rounded-2xl border border-border bg-white p-12 text-center text-sm text-muted'>
        Loading…
      </div>
    );
  if (error)
    return (
      <div className='rounded-2xl border border-accent bg-accent/10 p-6 text-sm text-accent'>
        {error}
      </div>
    );

  const now = new Date();
  const upcoming = appointments.filter(
    (a) => new Date(a.scheduled_at) >= now && a.status !== 'cancelled',
  );
  const past = appointments.filter(
    (a) => new Date(a.scheduled_at) < now || a.status === 'cancelled',
  );

  return (
    <div>
      <div className='mb-8'>
        <p className='text-xs font-bold uppercase tracking-[0.2em] text-primary'>
          Patient portal
        </p>
        <h1 className='mt-2 font-display-bold text-3xl text-secondary md:text-4xl'>
          Hello, {name}
        </h1>
      </div>
      <div className='grid gap-4 sm:grid-cols-2'>
        <a
          href='/portal/book'
          className='group rounded-2xl border border-border bg-white p-6 hover:border-primary/40 hover:shadow-md'>
          <p className='font-semibold text-slate-900'>Book a consultation</p>
          <p className='mt-1 text-xs text-muted'>
            Choose a specialty, doctor, and time.
          </p>
        </a>
        <a
          href='/specialties'
          className='group rounded-2xl border border-border bg-white p-6 hover:border-primary/40 hover:shadow-md'>
          <p className='font-semibold text-slate-900'>Browse specialties</p>
          <p className='mt-1 text-xs text-muted'>
            See what our doctors treat and fees.
          </p>
        </a>
      </div>
      <section className='mt-10'>
        <h2 className='font-display-bold text-xl text-secondary'>
          Upcoming appointments
        </h2>
        <div className='mt-4 space-y-3'>
          {upcoming.map((a) => (
            <a
              key={a.id}
              href={`/portal/consultation/${a.id}`}
              className='block rounded-xl border border-border bg-white p-5 transition-all hover:border-primary/40 hover:shadow-sm'>
              <div className='flex flex-wrap items-center justify-between gap-3'>
                <div>
                  <p className='font-semibold text-slate-900'>
                    {a.specialty_name}
                  </p>
                  <p className='mt-1 text-xs text-muted'>
                    {formatNairobiDate(a.scheduled_at)} ·{' '}
                    {formatNairobiTime(a.scheduled_at)} EAT
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${a.status === 'in_progress' ? 'bg-accent text-white animate-pulse' : a.payment_status === 'manual_confirmed' || a.payment_status === 'mpesa_confirmed' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}`}>
                  {a.status === 'in_progress'
                    ? 'Join Call Now'
                    : a.payment_status === 'pending'
                      ? 'Payment pending'
                      : 'Confirmed'}
                </span>
              </div>
            </a>
          ))}
        </div>
      </section>
      {prescriptions.length > 0 && (
        <section className='mt-10'>
          <h2 className='font-display-bold text-xl text-secondary'>
            My Prescriptions
          </h2>
          <div className='mt-4 space-y-3'>
            {prescriptions.map((rx) => (
              <div
                key={rx.id}
                className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-white p-5'>
                <div>
                  <p className='font-semibold text-slate-900'>
                    {rx.doctor_name}
                  </p>
                  <p className='mt-1 text-xs text-muted'>
                    {rx.specialty_name} · Issued{' '}
                    {formatNairobiDate(rx.issued_at)}
                  </p>
                </div>
                <button
                  onClick={async () => {
                    const {
                      data: { session },
                    } = await supabase.auth.getSession();
                    const res = await fetch(`/api/prescriptions/${rx.id}.pdf`, {
                      headers: {
                        Authorization: `Bearer ${session?.access_token}`,
                      },
                    });
                    if (!res.ok)
                      return alert('Failed to download prescription');
                    const blob = await res.blob();
                    const url = window.URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `SPMH-Prescription-${rx.id.slice(0, 8)}.pdf`;
                    a.click();
                  }}
                  className='inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-xs font-semibold text-white hover:bg-primary-dark'>
                  <svg
                    className='h-4 w-4'
                    xmlns='http://www.w3.org/2000/svg'
                    viewBox='0 0 24 24'
                    fill='none'
                    stroke='currentColor'
                    strokeWidth='2'
                    strokeLinecap='round'
                    strokeLinejoin='round'>
                    <path d='M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' />
                    <polyline points='7 10 12 15 17 10' />
                    <line x1='12' x2='12' y1='15' y2='3' />
                  </svg>
                  Download PDF
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
