import {ArrowRight, Tag, X} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import type {ProductCategory, PromotionalBannerConfig} from '../types/store';

interface PromotionalBannerProps {
  promoBanner?: PromotionalBannerConfig;
  dismissed: boolean;
  onDismiss: () => void;
  onAction: (targetCategory?: ProductCategory) => void;
}

export function PromotionalBanner({
  promoBanner,
  dismissed,
  onDismiss,
  onAction,
}: PromotionalBannerProps) {
  const isVisible = Boolean(
    promoBanner?.enabled && promoBanner.title.trim().length > 0 && !dismissed
  );

  return (
    <AnimatePresence initial={false}>
      {isVisible && promoBanner && (
        <motion.section
          key="storefront-promo-banner"
          aria-label="Penawaran Spesial Hari Ini"
          initial={{opacity: 0, y: -12}}
          animate={{opacity: 1, y: 0}}
          exit={{opacity: 0, height: 0, overflow: 'hidden'}}
          transition={{duration: 0.24, ease: [0.22, 1, 0.36, 1]}}
          className="bg-[#14532D] dark:bg-emerald-950 border-b border-emerald-800/40 dark:border-emerald-800/80 text-white"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-white/12 border border-white/20 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                <Tag className="w-4 h-4 text-emerald-200" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {promoBanner.badge.trim() && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[11px] font-semibold tracking-wide text-emerald-100 whitespace-nowrap">
                      {promoBanner.badge}
                    </span>
                  )}
                  <p className="text-sm font-bold text-white leading-snug">
                    {promoBanner.title}
                  </p>
                </div>
                {promoBanner.description.trim() && (
                  <p className="text-xs text-emerald-100/90 mt-1 leading-relaxed">
                    {promoBanner.description}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-11 sm:pl-0">
              <motion.button
                type="button"
                whileTap={{scale: 0.97}}
                onClick={() => onAction(promoBanner.targetCategory)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] rounded-lg bg-white text-[#14532D] hover:bg-emerald-50 dark:bg-emerald-400 dark:text-zinc-950 dark:hover:bg-emerald-300 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span>{promoBanner.ctaLabel || 'Lihat Promo'}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </motion.button>

              <button
                type="button"
                onClick={onDismiss}
                aria-label="Tutup banner penawaran"
                className="p-1.5 rounded-lg text-emerald-100/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
