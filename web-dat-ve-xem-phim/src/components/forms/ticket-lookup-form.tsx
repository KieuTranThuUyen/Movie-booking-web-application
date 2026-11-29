'use client';
import { BookingStatus, PaymentStatus, TicketStatus, } from '@prisma/client';
import QRCode from 'qrcode';
import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
type BookingTicket = {
    id: string;
    seatCode: string;
    price: number;
    seatId: string;
    status: TicketStatus;
    canceledAt: string | null;
    qrCode: string | null;
};
type BookingCombo = {
    id: string;
    quantity: number;
    unitPrice: number;
    status: TicketStatus;
    qrCode: string | null;
    combo: {
        id: string;
        name: string;
        description?: string | null;
    };
};
type BookingItem = {
    id: string;
    bookingCode: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    status: BookingStatus;
    paymentStatus: PaymentStatus;
    paymentMethod: string;
    totalPrice: number;
    refundedAmount: number;
    createdAt: string;
    showtime: {
        startTime: string;
        movie: {
            title: string;
        };
        format: string;
        language: string;
        hall: {
            name: string;
            cinema: {
                name: string;
                address: string;
            };
        };
    };
    tickets: BookingTicket[];
    combos?: BookingCombo[];
};
type DialogMode = 'view' | 'print';
function formatMoney(value: number) {
    return `${value.toLocaleString('vi-VN')} đ`;
}
function escapeHtml(value: string) {
    return value.replace(/[&<>'"]/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        "'": '&#39;',
        '"': '&quot;',
    })[character] ?? character);
}
function getPrintErrorMessage(error: unknown) {
    if (error instanceof Error && error.message === 'NO_PRINTABLE_ITEMS')
        return 'Đơn này không còn vé hoặc combo hiệu lực để in.';
    return 'Không thể tạo bản in vé. Vui lòng thử lại.';
}
function getPaymentMethodLabel(method: string) {
    switch (method) {
        case 'CASH':
            return 'Thanh toán tại quầy';
        case 'VNPAY':
            return 'VNPay';
        case 'MOMO':
            return 'MoMo';
        case 'ZALOPAY':
            return 'ZaloPay';
        case 'BANKING':
            return 'Chuyển khoản ngân hàng';
        case 'SEPAY':
            return 'SePay Sandbox';
        default:
            return method;
    }
}
function getBookingStatusLabel(status: BookingStatus) {
    switch (status) {
        case BookingStatus.PENDING:
            return 'Chờ xử lý';
        case BookingStatus.CONFIRMED:
            return 'Đã xác nhận';
        case BookingStatus.CANCELED:
            return 'Đã hủy';
        default:
            return status;
    }
}
function getBookingStatusClass(status: BookingStatus) {
    switch (status) {
        case BookingStatus.CONFIRMED:
            return 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200';
        case BookingStatus.CANCELED:
            return 'border-rose-400/30 bg-rose-500/10 text-rose-200';
        default:
            return 'border-amber-400/30 bg-amber-500/10 text-amber-200';
    }
}
function getPaymentStatusLabel(status: PaymentStatus) {
    switch (status) {
        case PaymentStatus.UNPAID:
            return 'Chưa thanh toán';
        case PaymentStatus.PAID:
            return 'Đã thanh toán';
        case PaymentStatus.PARTIALLY_REFUNDED:
            return 'Đã hoàn tiền một phần';
        case PaymentStatus.REFUNDED:
            return 'Đã hoàn tiền';
        default:
            return status;
    }
}
function getPaymentStatusClass(status: PaymentStatus) {
    switch (status) {
        case PaymentStatus.PAID:
            return 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200';
        case PaymentStatus.PARTIALLY_REFUNDED:
            return 'border-orange-400/30 bg-orange-500/10 text-orange-200';
        case PaymentStatus.REFUNDED:
            return 'border-purple-400/30 bg-purple-500/10 text-purple-200';
        default:
            return 'border-amber-400/30 bg-amber-500/10 text-amber-200';
    }
}
function getTicketPaymentStatusDisplay(status: PaymentStatus) {
    switch (status) {
        case PaymentStatus.UNPAID:
            return { label: 'Chưa thanh toán', className: 'bg-amber-500/10 text-amber-300' };
        case PaymentStatus.PARTIALLY_REFUNDED:
            return { label: 'Đã thanh toán một phần hoàn tiền', className: 'bg-orange-500/10 text-orange-300' };
        case PaymentStatus.REFUNDED:
            return { label: 'Đã hoàn tiền', className: 'bg-purple-500/10 text-purple-300' };
        default:
            return { label: 'Đã thanh toán', className: 'bg-emerald-500/10 text-emerald-300' };
    }
}
async function printTicketPageMarkup(booking: BookingItem, options?: {
    seatCode?: string;
    comboId?: string;
}) {
    const ticketsToPrint = options?.seatCode
        ? booking.tickets.filter((ticket) => ticket.seatCode === options.seatCode && ticket.status === TicketStatus.ACTIVE)
        : options?.comboId
            ? []
            : booking.tickets.filter((ticket) => ticket.status === TicketStatus.ACTIVE);
    const combos = booking.combos ?? [];
    const combosToPrint = options?.comboId
        ? combos.filter((combo) => combo.id === options.comboId && combo.status === TicketStatus.ACTIVE)
        : options?.seatCode
            ? []
            : combos.filter((combo) => combo.status === TicketStatus.ACTIVE);
    if (ticketsToPrint.length === 0 && combosToPrint.length === 0)
        throw new Error('NO_PRINTABLE_ITEMS');
    const showtimeDate = new Date(booking.showtime.startTime);
    const ticketMarkup = await Promise.all(ticketsToPrint.map(async (ticket) => {
        const qrValue = ticket.qrCode ?? `${booking.bookingCode}-${ticket.id}-${ticket.seatCode}`;
        const ticketPaymentStatus = getTicketPaymentStatusDisplay(booking.paymentStatus);
        const qrImage = await QRCode.toDataURL(qrValue, {
            width: 220,
            margin: 2,
            color: { dark: '#000000', light: '#ffffff' },
        });
        return `<section data-ticket-status="ACTIVE" class="ticket-item overflow-hidden rounded-[32px] border shadow-2xl print:rounded-2xl print:shadow-none border-white/10 bg-slate-900">
  <div class="border-b p-6 sm:p-8 border-white/10 bg-gradient-to-r from-sky-500/20 via-slate-900 to-purple-500/20 print:border-slate-300 print:bg-white">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <p class="text-sm uppercase tracking-[0.35em] text-sky-300 print:text-slate-500">Vé điện tử</p>
        <h2 class="mt-2 text-3xl font-bold sm:text-4xl text-white print:text-black">${escapeHtml(booking.showtime.movie.title)}</h2>
        <p class="mt-2 text-sm text-slate-400 print:text-slate-600">Mã đơn: ${escapeHtml(booking.bookingCode)}</p>
        <p class="mt-1 text-sm font-semibold text-sky-300 print:text-black">Vé ${booking.tickets.findIndex((entry) => entry.id === ticket.id) + 1}/${booking.tickets.length}</p>
      </div>
      <div class="text-right">
        <div class="inline-flex rounded-full px-4 py-2 text-sm font-semibold ${getBookingStatusClass(booking.status)} print:border print:border-slate-300 print:bg-white print:text-black">${getBookingStatusLabel(booking.status)}</div>
        <div class="mt-2 inline-flex rounded-full px-4 py-2 text-sm font-semibold ${ticketPaymentStatus.className} print:border print:border-slate-300 print:bg-white print:text-black">${ticketPaymentStatus.label}</div>
        <div class="mt-2 inline-flex rounded-full px-4 py-2 text-sm font-semibold bg-emerald-500/10 text-emerald-300 print:border print:border-slate-300 print:bg-white print:text-black">Còn hiệu lực</div>
      </div>
    </div>
  </div>
  <div class="grid gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_220px] print:grid-cols-[1fr_220px]">
    <div class="space-y-6">
      <div><p class="text-xs uppercase tracking-wider text-slate-500">Rạp chiếu</p><p class="mt-1 text-lg font-semibold text-white print:text-black">${escapeHtml(booking.showtime.hall.cinema.name)}</p><p class="mt-1 text-sm text-slate-400 print:text-slate-600">${escapeHtml(booking.showtime.hall.cinema.address)}</p></div>
      <div><p class="text-xs uppercase tracking-wider text-slate-500">Phòng chiếu</p><p class="mt-1 text-lg font-semibold text-white print:text-black">${escapeHtml(booking.showtime.hall.name)}</p></div>
      <div class="grid gap-4 sm:grid-cols-2">
        <div><p class="text-xs uppercase tracking-wider text-slate-500">Ngày chiếu</p><p class="mt-1 font-semibold text-white print:text-black">${showtimeDate.toLocaleDateString('vi-VN')}</p></div>
        <div><p class="text-xs uppercase tracking-wider text-slate-500">Giờ chiếu</p><p class="mt-1 font-semibold text-white print:text-black">${showtimeDate.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</p></div>
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <div><p class="text-xs uppercase tracking-wider text-slate-500">Định dạng</p><p class="mt-1 font-semibold text-white print:text-black">${escapeHtml(booking.showtime.format)}</p></div>
        <div><p class="text-xs uppercase tracking-wider text-slate-500">Ngôn ngữ</p><p class="mt-1 font-semibold text-white print:text-black">${escapeHtml(booking.showtime.language)}</p></div>
      </div>
      <div><p class="text-xs uppercase tracking-wider text-slate-500">Khách hàng</p><p class="mt-1 font-semibold text-white print:text-black">${escapeHtml(booking.customerName)}</p>${booking.customerEmail ? `<p class="mt-1 text-sm text-slate-400 print:text-slate-600">${escapeHtml(booking.customerEmail)}</p>` : ''}${booking.customerPhone ? `<p class="mt-1 text-sm text-slate-400 print:text-slate-600">${escapeHtml(booking.customerPhone)}</p>` : ''}</div>
      <div><p class="text-xs uppercase tracking-wider text-slate-500">Ghế</p><div class="mt-2"><span class="inline-flex rounded-xl px-5 py-3 text-xl font-bold print:border print:border-slate-300 print:bg-white print:text-black bg-sky-500/10 text-sky-300">${escapeHtml(ticket.seatCode)}</span></div></div>
      <div><p class="text-xs uppercase tracking-wider text-slate-500">Giá vé</p><p class="mt-1 text-xl font-bold print:text-black text-white">${formatMoney(ticket.price)}</p></div>
      <div><p class="text-xs uppercase tracking-wider text-slate-500">Phương thức thanh toán</p><p class="mt-1 font-semibold text-white print:text-black">${escapeHtml(getPaymentMethodLabel(booking.paymentMethod))}</p></div>
    </div>
    <div class="flex flex-col items-center">
      <div class="rounded-[28px] border border-white/10 bg-white/5 p-4 print:border-slate-300 print:bg-white"><div class="rounded-2xl bg-white p-3"><img src="${qrImage}" alt="Mã QR ${escapeHtml(ticket.seatCode)}" width="180" height="180" class="h-[180px] w-[180px]"></div></div>
      <p class="mt-3 text-center text-xs text-slate-500 print:text-slate-600">QR của ghế ${escapeHtml(ticket.seatCode)}</p>
      <p class="mt-2 break-all text-center font-mono text-xs text-slate-500 print:text-slate-600">${escapeHtml(ticket.id)}</p>
    </div>
  </div>
  <div class="border-t p-6 text-center text-xs print:border-slate-300 border-white/10 text-slate-500 print:text-slate-600">Vui lòng xuất trình vé điện tử hoặc mã QR khi vào phòng chiếu.</div>
</section>`;
    }));
    const comboMarkup = await Promise.all(combosToPrint.map(async (combo) => {
        const qrImage = combo.qrCode
            ? await QRCode.toDataURL(combo.qrCode, {
                width: 220,
                margin: 2,
                color: { dark: '#000000', light: '#ffffff' },
            })
            : '';
        const lineTotal = combo.unitPrice * combo.quantity;
        return `<div data-ticket-status="ACTIVE" class="combo-ticket-item overflow-hidden rounded-[28px] border shadow-xl print:rounded-xl print:shadow-none border-amber-400/20 bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950/30 print:border-2 print:border-black print:bg-white print:from-white print:to-white">
  <div class="grid gap-0 md:grid-cols-[1fr_auto]">
    <div class="p-6 sm:p-8">
      <div class="flex flex-wrap items-center gap-2"><span class="rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wide bg-amber-400/15 text-amber-300">Combo</span><span class="rounded-full px-3 py-1 text-xs font-semibold bg-emerald-500/15 text-emerald-300">Còn hiệu lực</span></div>
      <h3 class="mt-4 text-2xl font-bold print:text-black text-white">${escapeHtml(combo.combo.name)}</h3>
      ${combo.combo.description ? `<p class="mt-2 text-sm text-slate-400">${escapeHtml(combo.combo.description)}</p>` : ''}
      <div class="mt-6 grid gap-4 sm:grid-cols-3">
        <div><p class="text-xs uppercase tracking-wide text-slate-500">Số lượng</p><p class="mt-1 text-lg font-semibold text-white">× ${combo.quantity}</p></div>
        <div><p class="text-xs uppercase tracking-wide text-slate-500">Đơn giá</p><p class="mt-1 text-lg font-semibold text-white">${formatMoney(combo.unitPrice)}</p></div>
        <div><p class="text-xs uppercase tracking-wide text-slate-500">Thành tiền</p><p class="mt-1 text-lg font-semibold text-amber-300">${formatMoney(lineTotal)}</p></div>
      </div>
      <p class="mt-5 text-xs text-slate-500">Mã đơn ${escapeHtml(booking.bookingCode)}${combo.qrCode ? ` · QR: ${escapeHtml(combo.qrCode)}` : ''}</p>
    </div>
    <div class="flex flex-col items-center justify-center gap-3 border-t border-white/10 bg-black/20 p-6 md:border-l md:border-t-0 md:px-8">
      ${qrImage
                ? `<div class="combo-qr-wrap rounded-2xl bg-white p-3 shadow-lg print:border print:border-black print:shadow-none"><div class="rounded-2xl bg-white p-3"><img src="${qrImage}" alt="Mã QR combo" width="180" height="180" class="h-[180px] w-[180px]"></div></div><p class="max-w-[140px] text-center text-xs text-slate-400 print:text-black">Quét tại quầy để nhận combo</p>`
                : '<p class="text-sm text-slate-500">Chưa có mã QR</p>'}
    </div>
  </div>
</div>`;
    }));
    const root = document.createElement('div');
    root.id = 'ticket-print-root';
    root.innerHTML = `<div id="electronic-ticket" class="space-y-8 print:space-y-0">${ticketMarkup.join('')}</div>${comboMarkup.length
        ? `<section class="combo-print-section mt-8 space-y-5 print:mt-4"><div class="flex flex-wrap items-end justify-between gap-3"><div><p class="text-sm uppercase tracking-[0.3em] text-amber-300/80">Ưu đãi kèm vé</p><h2 class="mt-1 text-2xl font-bold text-white">Combo bắp nước</h2></div><p class="text-sm text-slate-400">Xuất trình QR combo tại quầy</p></div><div class="grid gap-5">${comboMarkup.join('')}</div></section>`
        : ''}`;
    const style = document.createElement('style');
    style.id = 'ticket-print-style';
    style.textContent = `
@page{size:A4;margin:10mm}
#ticket-print-root{display:none}
@media print{
  body>*:not(#ticket-print-root){display:none!important}
  #ticket-print-root{display:block!important;color:#000!important;background:#fff!important}
  #electronic-ticket{width:100%!important;max-width:none!important;margin:0!important;padding:0!important}
  .ticket-item,.combo-ticket-item{display:block!important;width:100%!important;max-width:none!important;margin:0 0 16px!important;border:2px solid #000!important;border-radius:16px!important;box-shadow:none!important;background:#fff!important;color:#000!important;overflow:hidden!important;break-inside:avoid!important;page-break-inside:avoid!important}
  .ticket-item[data-ticket-status="ACTIVE"]+.ticket-item[data-ticket-status="ACTIVE"],.combo-ticket-item+.combo-ticket-item{break-before:page!important;page-break-before:always!important}
  .ticket-item *,.combo-ticket-item *{color:#000!important;border-color:#000!important;background-image:none!important}
  .combo-ticket-item .combo-qr-wrap{border:1px solid #000!important;background:#fff!important;border-radius:12px!important;padding:8px!important}
}`;
    document.head.appendChild(style);
    document.body.appendChild(root);
    const cleanup = () => {
        root.remove();
        style.remove();
        window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup, { once: true });
    window.setTimeout(() => {
        window.print();
        window.setTimeout(cleanup, 1000);
    }, 100);
}
export function TicketLookupForm() {
    const router = useRouter();
    const [query, setQuery] = useState('');
    const [bookings, setBookings] = useState<BookingItem[]>([]);
    const [loading, setLoading] = useState(false);
    const [searched, setSearched] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [dialogBooking, setDialogBooking] = useState<BookingItem | null>(null);
    const [dialogMode, setDialogMode] = useState<DialogMode>('print');
    const [selectedSeatCodes, setSelectedSeatCodes] = useState<string[]>([]);
    const [selectedComboIds, setSelectedComboIds] = useState<string[]>([]);
    const [printing, setPrinting] = useState(false);
    const handleSearch = async (event?: FormEvent) => {
        event?.preventDefault();
        const q = query.trim();
        if (!q) {
            setError('Vui lòng nhập mã đơn hoặc số điện thoại.');
            setBookings([]);
            setSearched(false);
            return;
        }
        setLoading(true);
        setError('');
        setMessage('');
        setSearched(true);
        try {
            const response = await fetch(`/api/admin/bookings?q=${encodeURIComponent(q)}`, {
                method: 'GET',
                cache: 'no-store',
            });
            const data = (await response.json()) as {
                bookings?: BookingItem[];
                message?: string;
            };
            if (!response.ok) {
                setError(data.message || 'Không thể tìm đơn đặt vé.');
                setBookings([]);
                return;
            }
            const list = data.bookings ?? [];
            setBookings(list);
            if (list.length === 0) {
                setMessage('Không tìm thấy đơn nào khớp với từ khóa.');
            }
            else {
                setMessage(`Tìm thấy ${list.length} đơn.`);
            }
        }
        catch (err) {
            console.error(err);
            setError('Có lỗi xảy ra khi tìm kiếm.');
            setBookings([]);
        }
        finally {
            setLoading(false);
        }
    };
    const getActiveTickets = (booking: BookingItem) => booking.tickets.filter((t) => t.status === TicketStatus.ACTIVE);
    const getActiveCombos = (booking: BookingItem) => (booking.combos ?? []).filter((c) => c.status === TicketStatus.ACTIVE);
    const openDialog = (booking: BookingItem, mode: DialogMode) => {
        const active = getActiveTickets(booking);
        const activeCombos = getActiveCombos(booking);
        if (active.length === 0 && activeCombos.length === 0) {
            setError('Đơn này không còn vé / combo hiệu lực.');
            return;
        }
        // Xem vé → vào thẳng trang vé
        if (mode === 'view') {
            router.push(`/ve/${booking.id}`);
            return;
        }
        // 1 ghế, không combo → in trực tiếp
        if (active.length === 1 && activeCombos.length === 0) {
            setPrinting(true);
            setMessage('Đang mở hộp thoại in...');
            void printTicketPageMarkup(booking, { seatCode: active[0].seatCode })
                .catch((error: unknown) => setMessage(getPrintErrorMessage(error)))
                .finally(() => setPrinting(false));
            return;
        }
        // 1 combo, không ghế → in trực tiếp
        if (active.length === 0 && activeCombos.length === 1) {
            setPrinting(true);
            setMessage('Đang mở hộp thoại in...');
            void printTicketPageMarkup(booking, { comboId: activeCombos[0].id })
                .catch((error: unknown) => setMessage(getPrintErrorMessage(error)))
                .finally(() => setPrinting(false));
            return;
        }
        setDialogBooking(booking);
        setDialogMode('print');
        setSelectedSeatCodes(active.map((t) => t.seatCode));
        setSelectedComboIds(activeCombos.map((c) => c.id));
    };
    const closeDialog = () => {
        setDialogBooking(null);
        setSelectedSeatCodes([]);
        setSelectedComboIds([]);
    };
    const toggleSeat = (seatCode: string) => {
        setSelectedSeatCodes((current) => current.includes(seatCode)
            ? current.filter((c) => c !== seatCode)
            : [...current, seatCode]);
    };
    const toggleCombo = (comboId: string) => {
        setSelectedComboIds((current) => current.includes(comboId)
            ? current.filter((c) => c !== comboId)
            : [...current, comboId]);
    };
    const selectAllSeats = () => {
        if (!dialogBooking)
            return;
        setSelectedSeatCodes(getActiveTickets(dialogBooking).map((t) => t.seatCode));
        setSelectedComboIds(getActiveCombos(dialogBooking).map((c) => c.id));
    };
    const confirmDialog = () => {
        if (!dialogBooking ||
            (selectedSeatCodes.length === 0 && selectedComboIds.length === 0)) {
            return;
        }
        closeDialog();
        if (dialogMode === 'print') {
            setPrinting(true);
            setMessage('Đang mở hộp thoại in...');
            const onlyOneSeat = selectedSeatCodes.length === 1 && selectedComboIds.length === 0;
            const onlyOneCombo = selectedComboIds.length === 1 && selectedSeatCodes.length === 0;
            void printTicketPageMarkup(dialogBooking, onlyOneSeat
                ? { seatCode: selectedSeatCodes[0] }
                : onlyOneCombo
                    ? { comboId: selectedComboIds[0] }
                    : undefined)
                .catch((error: unknown) => setMessage(getPrintErrorMessage(error)))
                .finally(() => setPrinting(false));
        }
        else {
            router.push(`/ve/${dialogBooking.id}`);
        }
    };
    useEffect(() => {
        if (!dialogBooking)
            return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape')
                closeDialog();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [dialogBooking]);
    return (<div className="space-y-5">
      <form onSubmit={handleSearch} className="rounded-2xl border border-white/10 bg-white/5 p-4">
        <label className="block text-sm font-medium text-slate-300">
          Mã đơn hoặc số điện thoại
        </label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="VD: BK-ABC123 hoặc 09xxxxxxxx" className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-slate-900 px-4 py-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-sky-400/40" autoFocus/>
          <button type="submit" disabled={loading} className="rounded-2xl bg-sky-500 px-6 py-3 text-sm font-semibold text-white transition hover:bg-sky-400 disabled:opacity-50">
            {loading ? 'Đang tìm...' : 'Tra cứu'}
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Nhập mã đơn, SĐT, tên hoặc email khách để tìm nhanh và in vé.
        </p>
      </form>

      {message ? (<div className="rounded-2xl border border-emerald-400/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {message}
        </div>) : null}

      {error ? (<div className="rounded-2xl border border-rose-400/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>) : null}

      {searched && !loading && bookings.length === 0 && !error ? (<div className="rounded-2xl border border-white/10 bg-white/5 p-8 text-center text-sm text-slate-400">
          Không có đơn phù hợp. Kiểm tra lại mã đơn hoặc số điện thoại.
        </div>) : null}

      <div className="grid gap-4">
        {bookings.map((booking) => {
            const activeTickets = getActiveTickets(booking);
            const activeCombos = getActiveCombos(booking);
            const canUse = booking.status !== BookingStatus.CANCELED &&
                (activeTickets.length > 0 || activeCombos.length > 0);
            return (<article key={booking.id} className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-lg font-bold text-white">
                    {booking.bookingCode}
                  </div>
                  <div className="mt-1 text-sm text-slate-300">
                    {booking.showtime.movie.title}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {booking.showtime.hall.cinema.name} ·{' '}
                    {booking.showtime.hall.name}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <span className={`rounded-full border px-3 py-1 text-xs font-medium ${getBookingStatusClass(booking.status)}`}>
                    {getBookingStatusLabel(booking.status)}
                  </span>
                  <span className={`rounded-full border px-3 py-1 text-xs font-medium ${getPaymentStatusClass(booking.paymentStatus)}`}>
                    {getPaymentStatusLabel(booking.paymentStatus)}
                  </span>
                </div>
              </div>

              <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <div className="text-xs text-slate-500">Khách hàng</div>
                  <div className="mt-0.5 font-medium text-slate-200">
                    {booking.customerName}
                  </div>
                  <div className="text-slate-400">
                    {booking.customerPhone}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Suất chiếu</div>
                  <div className="mt-0.5 text-slate-200">
                    {new Date(booking.showtime.startTime).toLocaleString('vi-VN')}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">
                    Ghế còn hiệu lực
                  </div>
                  <div className="mt-0.5 font-semibold text-emerald-300">
                    {activeTickets.length > 0
                    ? activeTickets.map((t) => t.seatCode).join(', ')
                    : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Tổng tiền</div>
                  <div className="mt-0.5 font-bold text-white">
                    {formatMoney(booking.totalPrice)}
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                {canUse ? (<>
                    <button type="button" onClick={() => openDialog(booking, 'print')} disabled={printing} className="inline-flex items-center rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-400 disabled:opacity-50">
                      🖨 In vé
                    </button>
                    <button type="button" onClick={() => openDialog(booking, 'view')} className="inline-flex items-center rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/10">
                      Xem vé
                    </button>
                  </>) : (<span className="inline-flex items-center rounded-xl border border-white/10 bg-white/5 px-5 py-2.5 text-sm text-slate-500">
                    Không thể in / xem (đơn đã hủy hoặc hết vé)
                  </span>)}
              </div>
            </article>);
        })}
      </div>

      {dialogBooking && typeof document !== 'undefined' ? createPortal((<div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="ticket-dialog-title" onClick={(e) => {
                if (e.target === e.currentTarget)
                    closeDialog();
            }}>
          <div className="w-full max-w-md rounded-3xl border border-white/10 bg-slate-950 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="ticket-dialog-title" className="text-lg font-semibold text-white">
                  {dialogMode === 'print'
                ? 'Chọn vé / combo cần in'
                : 'Chọn vé cần xem'}
                </h3>
                <p className="mt-1 text-sm text-slate-400">
                  {dialogBooking.bookingCode} ·{' '}
                  {dialogBooking.showtime.movie.title}
                </p>
              </div>
              <button type="button" onClick={closeDialog} className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-xl text-slate-400 transition hover:bg-white/10 hover:text-white" aria-label="Đóng">
                ×
              </button>
            </div>

            <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
              {getActiveTickets(dialogBooking).map((ticket) => {
                const checked = selectedSeatCodes.includes(ticket.seatCode);
                return (<label key={ticket.id} className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition ${checked
                        ? 'border-sky-400/40 bg-sky-500/10'
                        : 'border-white/10 bg-white/5 hover:bg-white/10'}`}>
                    <div className="flex items-center gap-3">
                      <input type="checkbox" checked={checked} onChange={() => toggleSeat(ticket.seatCode)} className="h-4 w-4 rounded border-white/20 bg-slate-900 text-sky-500 focus:ring-sky-400"/>
                      <span className="font-semibold text-white">
                        Ghế {ticket.seatCode}
                      </span>
                    </div>
                    <span className="text-sm text-slate-400">
                      {formatMoney(ticket.price)}
                    </span>
                  </label>);
            })}

              {getActiveCombos(dialogBooking).map((c) => {
                const checked = selectedComboIds.includes(c.id);
                return (<label key={c.id} className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition ${checked
                        ? 'border-amber-400/40 bg-amber-500/10'
                        : 'border-white/10 bg-white/5 hover:bg-white/10'}`}>
                    <div className="flex items-center gap-3">
                      <input type="checkbox" checked={checked} onChange={() => toggleCombo(c.id)} className="h-4 w-4 rounded border-white/20 bg-slate-900 text-amber-500 focus:ring-amber-400"/>
                      <span className="font-semibold text-white">
                        Combo {c.combo.name} ×{c.quantity}
                      </span>
                    </div>
                    <span className="text-sm text-slate-400">
                      {formatMoney(c.unitPrice * c.quantity)}
                    </span>
                  </label>);
            })}
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={selectAllSeats} className="rounded-xl border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10">
                Chọn tất cả
              </button>
              <button type="button" onClick={() => setSelectedSeatCodes([])} className="rounded-xl border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10">
                Bỏ chọn
              </button>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" onClick={confirmDialog} disabled={selectedSeatCodes.length === 0 &&
                selectedComboIds.length === 0} className="flex-1 rounded-2xl bg-sky-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40">
                {dialogMode === 'print' ? 'In' : 'Xem'}{' '}
                {selectedSeatCodes.length + selectedComboIds.length > 0
                ? `(${selectedSeatCodes.length} vé${selectedComboIds.length
                    ? ` + ${selectedComboIds.length} combo`
                    : ''})`
                : ''}
              </button>
              <button type="button" onClick={closeDialog} className="rounded-2xl border border-white/10 px-4 py-3 text-sm font-medium text-slate-300 transition hover:bg-white/10">
                Hủy
              </button>
            </div>

            <p className="mt-3 text-xs text-slate-500">
              {dialogMode === 'print'
                ? 'In trắng đen tại đây. Có thể chọn ghế và/hoặc combo.'
                : 'Chuyển sang trang vé để xem chi tiết.'}
            </p>
          </div>
        </div>), document.body) : null}
    </div>);
}
