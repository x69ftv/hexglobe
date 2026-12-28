import {
  ArrowLeft,
  ArrowUpCircle,
  ArrowUpRight,
  Award,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  Coins,
  Compass,
  Crosshair,
  Crown,
  Droplets,
  Flag,
  Flame,
  Gauge,
  Gem,
  Gift,
  Globe2,
  HelpCircle,
  Lock,
  Map,
  Maximize2,
  Menu,
  MessageSquare,
  MousePointerClick,
  Music2,
  Play,
  Save,
  Search,
  Send,
  Shield,
  ShieldCheck,
  ShieldPlus,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  VolumeOff,
  X,
  Zap,
  type LucideIcon,
  type LucideProps,
} from 'lucide-react';

const DEFAULT_STROKE = 1.9;

/** Standardized icon wrapper ensuring crisp stroke weight and smooth hover feedback. */
export function GameIcon({ icon: Icon, size = 16, strokeWidth = DEFAULT_STROKE, className = '', ...rest }: LucideProps & { icon: LucideIcon }) {
  return <Icon size={size} strokeWidth={strokeWidth} className={`shrink-0 ${className}`} {...rest} />;
}

const wrap = (Icon: LucideIcon, defaultSize = 17) =>
  function WrappedIcon({ size = defaultSize, strokeWidth = DEFAULT_STROKE, className = '', ...rest }: LucideProps) {
    return <Icon size={size} strokeWidth={strokeWidth} className={`shrink-0 ${className}`} {...rest} />;
  };

// Abilities Dock
export const IconBomb = wrap(Flame, 17);
export const IconFill = wrap(Droplets, 17);
export const IconShield = wrap(Shield, 15);
export const IconShieldPlus = wrap(ShieldPlus, 17);
export const IconShieldCheck = wrap(ShieldCheck, 15);
export const IconSpear = wrap(ArrowUpRight, 17);
export const IconOvercharge = wrap(Zap, 17);

// Navigation & Controls
export const IconMenu = wrap(Menu, 16);
export const IconSettings = wrap(SlidersHorizontal, 17);
export const IconShop = wrap(ShoppingBag, 17);
export const IconBorders = wrap(Map, 17);
export const IconSound = wrap(Volume2, 17);
export const IconMute = wrap(VolumeX, 17);
export const IconMusic = wrap(Music2, 17);
export const IconMusicOff = wrap(VolumeOff, 17);
export const IconBots = wrap(Bot, 17);
export const IconGlobe = wrap(Globe2, 18);
export const IconPlay = wrap(Play, 15);
export const IconSave = wrap(Save, 15);
export const IconTrash = wrap(Trash2, 14);
export const IconLocate = wrap(Crosshair, 15);
export const IconSearch = wrap(Search, 14);
export const IconClose = wrap(X, 14);
export const IconChevron = wrap(ChevronDown, 14);
export const IconArrowLeft = wrap(ArrowLeft, 15);
export const IconExpand = wrap(Maximize2, 13);
export const IconCheck = wrap(Check, 13);
export const IconCheckCircle = wrap(CheckCircle2, 14);
export const IconLock = wrap(Lock, 12);
export const IconUsers = wrap(Users, 13);

// Progression, Stats, Chat & Quizzes
export const IconChat = wrap(MessageSquare, 17);
export const IconSend = wrap(Send, 14);
export const IconCoin = wrap(Coins, 13);
export const IconGift = wrap(Gift, 14);
export const IconAward = wrap(Award, 15);
export const IconCrown = wrap(Crown, 14);
export const IconFlag = wrap(Flag, 14);
export const IconSparkles = wrap(Sparkles, 14);
export const IconCompass = wrap(Compass, 14);
export const IconTrophy = wrap(Trophy, 15);
export const IconQuiz = wrap(HelpCircle, 15);
export const IconClicks = wrap(MousePointerClick, 13);
export const IconRegen = wrap(TrendingUp, 12);
export const IconGem = wrap(Gem, 12);
export const IconUpgradeTank = wrap(ArrowUpCircle, 15);
export const IconUpgradeRegen = wrap(Gauge, 15);
export const IconQuests = wrap(Compass, 17);
export const IconPalette = wrap(Sparkles, 17);

export const Hex = ({ color, size = 12, className = '' }: { color: string; size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden>
    <path d="M12 1.5l9.1 5.25v10.5L12 22.5l-9.1-5.25V6.75z" fill={color} />
  </svg>
);
