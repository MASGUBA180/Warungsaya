import {AnimatePresence, motion} from 'motion/react';
import {useEffect, useState} from 'react';

interface SplashIntroProps {
  storeName?: string;
  logoImage?: string;
  onFinished?: () => void;
}

const SPLASH_SESSION_KEY = 'tdj_splash_played_v1';

export function SplashIntro({
  storeName = 'Toko Dimas Jaya',
  logoImage,
  onFinished,
}: SplashIntroProps) {
  const [visible, setVisible] = useState<boolean>(() => {
    try {
      if (window.sessionStorage.getItem(SPLASH_SESSION_KEY) === '1') {
        return false;
      }
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        return false;
      }
    } catch {
      // ignore storage/media errors
    }
    return true;
  });

  useEffect(() => {
    if (!visible) {
      onFinished?.();
      return undefined;
    }
    try {
      window.sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
    } catch {
      // ignore
    }
    const timer = window.setTimeout(() => {
      setVisible(false);
      onFinished?.();
    }, 1350);
    return () => window.clearTimeout(timer);
  }, [visible, onFinished]);

  const handleDismiss = () => {
    setVisible(false);
    onFinished?.();
  };

  const nameWords = storeName.trim().split(/\s+/);
  const firstWord = nameWords[0] || 'Toko';
  const restWords = nameWords.slice(1).join(' ');

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="dialog"
          aria-label={`Memuat ${storeName}`}
          initial={{opacity: 1}}
          exit={{opacity: 0, transition: {duration: 0.35, ease: 'easeOut'}}}
          onClick={handleDismiss}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center px-6 select-none cursor-pointer bg-[radial-gradient(circle_at_center,#14532D_0%,#072916_45%,#031109_100%)] text-white"
        >
          <motion.div
            initial={{opacity: 0, scale: 0.9, y: 10}}
            animate={{opacity: 1, scale: 1, y: 0}}
            transition={{duration: 0.45, ease: 'easeOut'}}
            className="flex flex-col items-center text-center"
          >
            {/* Glowing emblem with rotating orbital ring */}
            <div className="relative w-28 h-28 flex items-center justify-center mb-6">
              <motion.div
                aria-hidden="true"
                animate={{rotate: 360}}
                transition={{duration: 2.2, repeat: Infinity, ease: 'linear'}}
                className="absolute inset-0 rounded-full border-2 border-emerald-400/25 border-t-emerald-300 shadow-[0_0_28px_rgba(52,211,153,0.28)]"
              />
              <motion.div
                aria-hidden="true"
                initial={{scale: 0.85, opacity: 0}}
                animate={{scale: 1, opacity: 1}}
                transition={{duration: 0.4, delay: 0.08}}
                className="w-22 h-22 rounded-full bg-white/95 p-1.5 shadow-xl flex items-center justify-center overflow-hidden"
              >
                <img
                  src={logoImage || '/icon.svg'}
                  alt={`Logo ${storeName}`}
                  className="w-full h-full object-cover rounded-full"
                />
              </motion.div>
            </div>

            {/* Store Title */}
            <motion.h1
              initial={{opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              transition={{duration: 0.4, delay: 0.16}}
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight"
            >
              <span className="text-emerald-300">{firstWord}</span>
              {restWords ? <span className="text-white"> {restWords}</span> : null}
            </motion.h1>

            {/* Subtitle */}
            <motion.p
              initial={{opacity: 0}}
              animate={{opacity: 1}}
              transition={{duration: 0.4, delay: 0.28}}
              className="mt-2.5 text-[10px] sm:text-xs font-medium tracking-[0.2em] uppercase text-emerald-200/75"
            >
              Sembako · Timbang · Kasir · Gudang · Antar
            </motion.p>

            {/* Progress bar */}
            <div className="mt-6 w-36 h-1 rounded-full bg-white/15 overflow-hidden">
              <motion.div
                initial={{x: '-100%'}}
                animate={{x: '0%'}}
                transition={{duration: 1.15, ease: 'easeInOut'}}
                className="h-full w-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-200"
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
