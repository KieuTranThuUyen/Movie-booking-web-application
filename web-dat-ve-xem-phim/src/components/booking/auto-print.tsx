'use client';
import { useEffect, useRef } from 'react';




export function AutoPrint({ enabled }: {
    enabled: boolean;
}) {
    const didPrint = useRef(false);
    useEffect(() => {
        if (!enabled || didPrint.current)
            return;
        didPrint.current = true;
        let cancelled = false;
        const startedAt = Date.now();
        const printWhenReady = () => {
            if (cancelled)
                return;
            const printableContent = '#electronic-ticket *, .combo-print-section *';
            const hasQrPlaceholder = Array.from(document.querySelectorAll(printableContent)).some((element) => element.textContent?.replace(/\s+/g, ' ').trim().includes('Đang tạo QR...'));
            const imagesReady = Array.from(document.querySelectorAll<HTMLImageElement>('#electronic-ticket img, .combo-print-section img')).every((image) => image.complete && image.naturalWidth > 0);
            const timedOut = Date.now() - startedAt > 10000;
            if ((!hasQrPlaceholder && imagesReady) || timedOut) {
                window.print();
                return;
            }
            window.setTimeout(printWhenReady, 100);
        };
        const timer = window.setTimeout(printWhenReady, 100);
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [enabled]);
    return null;
}
