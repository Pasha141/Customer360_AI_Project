import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Compass,
  Play,
  PlayCircle,
  Search,
  Video,
  X,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { PageId } from '../data/sampleData';

interface GuidedTourGlossaryProps {
  open: boolean;
  initialTab?: 'guide' | 'glossary';
  onClose: () => void;
  onNavigate: (page: PageId) => void;
}

type ModalView = 'hub' | 'text-guide' | 'video-list' | 'video-player';

interface GuideStep {
  step: number;
  title: string;
  summary: string;
  actionLabel: string;
  targetPage: PageId;
}

const GUIDE_STEPS: GuideStep[] = [
  {
    step: 1,
    title: 'Upload Your Dataset',
    summary:
      'Open Data Management to upload any retail CSV file. Customer360 AI auto-detects columns like Customer ID, Invoice ID, Date, Quantity, Price, City, State, Category, and Payment Method.',
    actionLabel: 'Open Data Management',
    targetPage: 'data-management',
  },
  {
    step: 2,
    title: 'Select or Switch Active Dataset',
    summary:
      'Use the Active Dataset selector in the dark olive sidebar or Data Management to switch cleanly between the Synthetic Indian Retail Demo, UK Sample, or your uploaded company files.',
    actionLabel: 'Manage Datasets',
    targetPage: 'data-management',
  },
  {
    step: 3,
    title: 'Understand Dashboard KPIs',
    summary:
      'Start on Executive Dashboard to see Net Revenue, Orders, Active Customers, Average Order Value, and Repeat Rate—alongside period-over-period growth arrows and plain-English insights.',
    actionLabel: 'Go to Dashboard',
    targetPage: 'dashboard',
  },
  {
    step: 4,
    title: 'Read RFM Scores (1–5 Scale)',
    summary:
      'Recency (R) measures how recently a buyer ordered, Frequency (F) measures how often they return, and Monetary (M) measures total spend. Score 5 is best; 1 is lowest.',
    actionLabel: 'Open RFM Analytics',
    targetPage: 'rfm-analysis',
  },
  {
    step: 5,
    title: 'Understand Customer Segments',
    summary:
      'Every customer is placed into 1 of 11 clear business groups (e.g., Champions, At Risk, Cannot Lose Them, About to Sleep). Click any segment card to filter its exact customer list.',
    actionLabel: 'View 11 Segments',
    targetPage: 'segmentation',
  },
  {
    step: 6,
    title: 'Search an Individual Customer',
    summary:
      'Open Customer 360° and type any Customer ID (or click a top account) to inspect their purchase timeline, AOV, favorite products, historical spend, estimated future CLV, and next best action.',
    actionLabel: 'Open Customer 360°',
    targetPage: 'customer-analytics',
  },
  {
    step: 7,
    title: 'Interpret Churn Predictions',
    summary:
      'Predictive Analytics splits history chronologically to predict which buyers may stop returning over the next 60–120 days, prioritizing High-Risk accounts for win-back campaigns.',
    actionLabel: 'Open Predictive Analytics',
    targetPage: 'predictive-analytics',
  },
  {
    step: 8,
    title: 'Simulate Campaigns & Generate Reports',
    summary:
      'Model discount and budget scenarios in Retention & Marketing, or export Excel, CSV, and Power BI star-schema bundles from Reports & Settings.',
    actionLabel: 'Open Reports & Exports',
    targetPage: 'reports-settings',
  },
];

interface GlossaryEntry {
  term: string;
  shortName: string;
  plainMeaning: string;
  businessUse: string;
}

const GLOSSARY_TERMS: GlossaryEntry[] = [
  {
    term: 'RFM (Recency, Frequency, Monetary)',
    shortName: 'RFM',
    plainMeaning:
      'A proven scoring method that grades each customer from 1 to 5 on how recently they bought (R), how often they buy (F), and how much they spend (M).',
    businessUse:
      'Separates loyal VIPs from slipping customers so marketing teams send the right message to each group.',
  },
  {
    term: 'CLV (Customer Lifetime Value)',
    shortName: 'CLV',
    plainMeaning:
      'Historical CLV is total past net spend from a customer. Estimated Future CLV (12M) projects likely spend over the next year based on order frequency and recency.',
    businessUse:
      'Helps decide how much you can profitably spend to retain or win back an account.',
  },
  {
    term: 'AOV (Average Order Value)',
    shortName: 'AOV',
    plainMeaning:
      'Total sales revenue divided by the number of completed orders—the typical basket size per checkout.',
    businessUse:
      'Bundling items or offering free-shipping thresholds above current AOV increases revenue without needing more traffic.',
  },
  {
    term: 'Churn Risk',
    shortName: 'Churn',
    plainMeaning:
      'The likelihood that a customer has stopped buying or will not place another order within the next 60–120 days.',
    businessUse:
      'Flags valuable accounts ("Cannot Lose Them" and "At Risk") early enough for win-back offers.',
  },
  {
    term: 'Retention Rate',
    shortName: 'Retention',
    plainMeaning:
      'The percentage of customers who come back for repeat purchases instead of buying only once.',
    businessUse:
      'Small improvements in repeat retention compound revenue much faster than expensive new-customer ads.',
  },
  {
    term: 'Cohort',
    shortName: 'Cohort',
    plainMeaning:
      'A group of customers who made their first purchase in the same month (for example, all January 2025 first-time buyers).',
    businessUse:
      'Cohort heatmaps reveal whether newer customer batches stay loyal longer or drop off earlier than older batches.',
  },
  {
    term: 'Pareto 80/20 Principle',
    shortName: 'Pareto',
    plainMeaning:
      'In retail, a small top share (often ~20% of customers) typically generates 70–80% of total revenue.',
    businessUse:
      'Guides executive focus toward protecting high-impact customers rather than spreading perks uniformly.',
  },
  {
    term: 'ROI (Return on Investment)',
    shortName: 'ROI',
    plainMeaning:
      'Net campaign profit (revenue gained minus discounts and fixed outreach cost) divided by total campaign cost.',
    businessUse:
      'Compares Conservative, Expected, and Optimistic discount scenarios before spending marketing budget.',
  },
];

interface GuideVideoItem {
  id: 'english-live' | 'hinglish-overview';
  title: string;
  language: 'English' | 'Hinglish';
  durationLabel: string;
  description: string;
  streamUrl: string;
  thumbUrl: string;
  downloadUrl: string;
}

const GUIDE_VIDEOS: GuideVideoItem[] = [
  {
    id: 'english-live',
    title: 'Customer360 AI — English Live Product Demo',
    language: 'English',
    durationLabel: '6 min 12 sec · 1080p',
    description:
      'Complete live browser walkthrough with English female narration and English subtitles.',
    streamUrl: '/api/guide-videos/english-live/stream',
    thumbUrl: '/api/guide-videos/english-live/thumb',
    downloadUrl: '/live-demo-en',
  },
  {
    id: 'hinglish-overview',
    title: 'Customer360 AI — Hinglish Product Overview',
    language: 'Hinglish',
    durationLabel: '3 min 22 sec · 1080p',
    description:
      'Earlier Customer360 AI product overview with Hinglish narration.',
    streamUrl: '/api/guide-videos/hinglish-overview/stream',
    thumbUrl: '/api/guide-videos/hinglish-overview/thumb',
    downloadUrl: '/demo-video',
  },
];

export const GuidedTourGlossary: React.FC<GuidedTourGlossaryProps> = ({
  open,
  initialTab = 'guide',
  onClose,
  onNavigate,
}) => {
  const [view, setView] = useState<ModalView>('hub');
  const [activeTab, setActiveTab] = useState<'guide' | 'glossary'>(initialTab);
  const [selectedVideo, setSelectedVideo] = useState<GuideVideoItem | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [videoStatus, setVideoStatus] = useState<
    Record<string, { available: boolean; source: 'local' | 'external' | 'missing'; envVar?: string }>
  >({});
  const videoRef = useRef<HTMLVideoElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setSelectedVideo(null);
    setVideoError(null);
    setVideoLoading(false);
    // Direct Glossary trigger opens straight into Text Guide -> Business Glossary; User Guide opens the 2-option hub.
    setView(initialTab === 'glossary' ? 'text-guide' : 'hub');
    let cancelled = false;
    fetch('/api/guide-videos/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data === 'object') setVideoStatus(data);
      })
      .catch(() => {
        // ignore status probe failure; stream error handler covers playback
      });
    return () => {
      cancelled = true;
    };
  }, [initialTab, open]);

  const filteredGlossary = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return GLOSSARY_TERMS;
    return GLOSSARY_TERMS.filter(
      (g) =>
        g.term.toLowerCase().includes(q) ||
        g.shortName.toLowerCase().includes(q) ||
        g.plainMeaning.toLowerCase().includes(q) ||
        g.businessUse.toLowerCase().includes(q)
    );
  }, [query]);

  const handleOpenVideo = (video: GuideVideoItem) => {
    setSelectedVideo(video);
    setVideoError(null);
    setVideoLoading(true);
    setView('video-player');
  };

  if (!open) return null;

  const headerTitle =
    view === 'hub'
      ? 'Customer360 AI — User Guide'
      : view === 'text-guide'
        ? 'Text Guide & Business Glossary'
        : view === 'video-list'
          ? 'Video Guides'
          : selectedVideo?.title ?? 'Video Player';

  const headerSubtitle =
    view === 'hub'
      ? 'Choose how you want to learn: follow the step-by-step Text Guide or watch the Video Guides'
      : view === 'text-guide'
        ? 'Plain-English walkthroughs and metric definitions for business owners and analysts'
        : view === 'video-list'
          ? 'Watch real Full HD Customer360 AI product walkthroughs right inside the app'
          : `${selectedVideo?.language ?? ''} · ${selectedVideo?.durationLabel ?? ''}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Customer360 AI User Guide and Glossary"
    >
      <div className="bg-[#F5EFE6] border border-[#C9A86A]/45 rounded-xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="bg-[#2A3324] px-5 sm:px-6 py-4 flex items-center justify-between gap-4 border-b border-[#C9A86A]/35">
          <div className="min-w-0">
            <h2 className="font-heading text-lg sm:text-xl font-bold text-[#F5EFE6] truncate">
              {headerTitle}
            </h2>
            <p className="text-xs text-[#C9A86A] mt-0.5 truncate">{headerSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide and glossary"
            className="p-1.5 rounded-md text-[#F5EFE6]/80 hover:text-[#F5EFE6] hover:bg-[#3B4632] transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-toolbar for non-hub views */}
        {view !== 'hub' && (
          <div className="px-5 sm:px-6 py-3 border-b border-[#D5C8AF] flex flex-wrap items-center justify-between gap-3 bg-[#E9DFC9]/55">
            <div className="flex flex-wrap items-center gap-2">
              {view === 'video-player' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (videoRef.current) videoRef.current.pause();
                      setView('video-list');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#F5EFE6] border border-[#C9A86A]/55 text-[#2A3324] hover:bg-[#2A3324] hover:text-[#F5EFE6] transition-colors whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Video Guides</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (videoRef.current) videoRef.current.pause();
                      setView('hub');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md text-[#2A3324] hover:bg-[#D5C8AF]/60 transition-colors whitespace-nowrap"
                  >
                    <span>User Guide Options</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setView('hub')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#F5EFE6] border border-[#C9A86A]/55 text-[#2A3324] hover:bg-[#2A3324] hover:text-[#F5EFE6] transition-colors whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to User Guide</span>
                </button>
              )}

              {view === 'text-guide' && (
                <div className="inline-flex bg-[#F5EFE6] border border-[#D5C8AF] rounded-lg p-1 ml-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('guide')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      activeTab === 'guide'
                        ? 'bg-[#2A3324] text-[#F5EFE6]'
                        : 'text-[#2A3324] hover:bg-[#E9DFC9]'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>8-Step User Guide</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('glossary')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      activeTab === 'glossary'
                        ? 'bg-[#2A3324] text-[#F5EFE6]'
                        : 'text-[#2A3324] hover:bg-[#E9DFC9]'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Business Glossary</span>
                  </button>
                </div>
              )}
            </div>

            {view === 'text-guide' && activeTab === 'glossary' && (
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#827968] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search RFM, CLV, AOV, churn..."
                  className="w-full bg-[#F5EFE6] border border-[#D5C8AF] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#2A3324]"
                />
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1">
          {view === 'hub' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 py-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('guide');
                  setView('text-guide');
                }}
                className="group text-left bg-[#2A3324] border border-[#C9A86A]/45 hover:border-[#C9A86A] rounded-xl p-6 flex flex-col justify-between gap-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl"
              >
                <div>
                  <div className="w-12 h-12 rounded-lg bg-[#C9A86A]/18 border border-[#C9A86A]/50 flex items-center justify-center text-[#C9A86A] mb-4 group-hover:bg-[#C9A86A] group-hover:text-[#2A3324] transition-colors">
                    <BookOpen className="w-6 h-6" />
                  </div>
                  <div className="text-[11px] font-semibold uppercase tracking-widest text-[#C9A86A]">
                    Option 1
                  </div>
                  <h3 className="font-heading text-2xl font-bold text-[#F5EFE6] mt-1">
                    Text Guide
                  </h3>
                  <p className="text-sm text-[#F5EFE6]/80 mt-2 leading-relaxed">
                    Follow the interactive 8-Step User Guide with jump links into every module and search the plain-English Business Glossary for RFM, CLV, AOV, churn, and cohort terms.
                  </p>
                </div>
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#C9A86A] group-hover:text-[#F5EFE6] transition-colors">
                  <span>Open 8-Step Guide &amp; Glossary</span>
                  <Compass className="w-4 h-4" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => setView('video-list')}
                className="group text-left bg-[#2A3324] border border-[#C9A86A]/45 hover:border-[#C9A86A] rounded-xl p-6 flex flex-col justify-between gap-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl"
              >
                <div>
                  <div className="w-12 h-12 rounded-lg bg-[#C9A86A]/18 border border-[#C9A86A]/50 flex items-center justify-center text-[#C9A86A] mb-4 group-hover:bg-[#C9A86A] group-hover:text-[#2A3324] transition-colors">
                    <PlayCircle className="w-6 h-6" />
                  </div>
                  <div className="text-[11px] font-semibold uppercase tracking-widest text-[#C9A86A]">
                    Option 2
                  </div>
                  <h3 className="font-heading text-2xl font-bold text-[#F5EFE6] mt-1">
                    Video Guides
                  </h3>
                  <p className="text-sm text-[#F5EFE6]/80 mt-2 leading-relaxed">
                    Watch our two Full HD Customer360 AI walkthrough videos right inside the app—choose between the English live browser demo or the Hinglish product overview.
                  </p>
                </div>
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#C9A86A] group-hover:text-[#F5EFE6] transition-colors">
                  <span>Browse 2 Video Guides</span>
                  <Video className="w-4 h-4" />
                </div>
              </button>
            </div>
          )}

          {view === 'text-guide' &&
            (activeTab === 'guide' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {GUIDE_STEPS.map((g) => (
                  <div
                    key={g.step}
                    className="bg-[#E9DFC9]/45 border border-[#D5C8AF] rounded-lg p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs font-semibold text-[#76543B]">
                        Step {g.step} of {GUIDE_STEPS.length}
                      </div>
                      <h3 className="font-heading text-base font-bold text-[#2A3324] mt-0.5">
                        {g.title}
                      </h3>
                      <p className="text-xs text-[#343126]/90 mt-1.5 leading-relaxed">
                        {g.summary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(g.targetPage);
                        onClose();
                      }}
                      className="self-start px-3 py-1.5 text-xs font-semibold rounded-md bg-[#2A3324] text-[#F5EFE6] hover:bg-[#3B4632] transition-colors whitespace-nowrap"
                    >
                      {g.actionLabel}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredGlossary.map((entry) => (
                  <div
                    key={entry.shortName}
                    className="bg-[#E9DFC9]/45 border border-[#D5C8AF] rounded-lg p-4"
                  >
                    <div className="font-heading text-base font-bold text-[#2A3324]">
                      {entry.term}
                    </div>
                    <p className="text-xs text-[#343126] mt-1 leading-relaxed">
                      <span className="font-semibold text-[#2A3324]">What it means: </span>
                      {entry.plainMeaning}
                    </p>
                    <p className="text-xs text-[#827968] mt-1 leading-relaxed">
                      <span className="font-semibold text-[#76543B]">How it helps business: </span>
                      {entry.businessUse}
                    </p>
                  </div>
                ))}
                {filteredGlossary.length === 0 && (
                  <p className="text-xs text-[#827968] py-8 text-center">
                    No glossary terms matched &ldquo;{query}&rdquo;. Try RFM, CLV, AOV, churn, retention, or cohort.
                  </p>
                )}
              </div>
            ))}

          {view === 'video-list' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {GUIDE_VIDEOS.map((vid) => (
                <article
                  key={vid.id}
                  className="bg-[#2A3324] border border-[#C9A86A]/40 rounded-xl overflow-hidden flex flex-col justify-between shadow-md hover:border-[#C9A86A] transition-colors"
                >
                  <div>
                    <div className="relative aspect-video bg-[#1E251A] overflow-hidden">
                      <img
                        src={vid.thumbUrl}
                        alt={vid.title}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#1E251A]/75 via-transparent to-transparent" />
                      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#2A3324]/92 border border-[#C9A86A]/70 text-[#C9A86A]">
                        {vid.language}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenVideo(vid)}
                        aria-label={`Play ${vid.title}`}
                        className="absolute inset-0 flex items-center justify-center group"
                      >
                        <span className="w-14 h-14 rounded-full bg-[#C9A86A]/92 text-[#2A3324] flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                          <Play className="w-6 h-6 ml-0.5 fill-current" />
                        </span>
                      </button>
                    </div>
                    <div className="p-4">
                      <div className="text-[11px] font-medium text-[#C9A86A]">
                        {vid.durationLabel}
                      </div>
                      <h3 className="font-heading text-base font-bold text-[#F5EFE6] mt-1">
                        {vid.title}
                      </h3>
                      <p className="text-xs text-[#F5EFE6]/78 mt-1.5 leading-relaxed">
                        {vid.description}
                      </p>
                      {videoStatus[vid.id]?.source === 'missing' && (
                        <p className="text-[11px] text-[#C9A86A] mt-2 leading-snug">
                          Video MP4 not mounted yet. Copy it locally or set{' '}
                          <code className="bg-[#1E251A] px-1 py-0.5 rounded">
                            {videoStatus[vid.id]?.envVar}
                          </code>
                          .
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="px-4 pb-4 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenVideo(vid)}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#C9A86A] text-[#2A3324] hover:bg-[#d8bc82] transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Play Video</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {view === 'video-player' && selectedVideo && (
            <div className="space-y-4">
              <div className="relative rounded-xl overflow-hidden bg-[#1B2217] border border-[#C9A86A]/45 aspect-video">
                {videoLoading && !videoError && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#1B2217]/80 text-[#F5EFE6] gap-2 pointer-events-none">
                    <Loader2 className="w-7 h-7 animate-spin text-[#C9A86A]" />
                    <span className="text-xs text-[#F5EFE6]/85">Loading video stream...</span>
                  </div>
                )}
                {videoError && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#1B2217] text-[#F5EFE6] p-6 text-center gap-3">
                    <AlertCircle className="w-8 h-8 text-[#C9A86A]" />
                    <p className="text-sm font-semibold">{videoError}</p>
                    <a
                      href={selectedVideo.downloadUrl}
                      className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#C9A86A] text-[#2A3324] hover:bg-[#d8bc82]"
                    >
                      Open Video Download Page
                    </a>
                  </div>
                )}
                <video
                  ref={videoRef}
                  key={selectedVideo.id}
                  controls
                  autoPlay
                  playsInline
                  preload="metadata"
                  poster={selectedVideo.thumbUrl}
                  src={selectedVideo.streamUrl}
                  onLoadStart={() => {
                    setVideoLoading(true);
                    setVideoError(null);
                  }}
                  onCanPlay={() => setVideoLoading(false)}
                  onWaiting={() => setVideoLoading(true)}
                  onPlaying={() => setVideoLoading(false)}
                  onError={() => {
                    setVideoLoading(false);
                    setVideoError(
                      'This video stream could not be loaded right now. Try refreshing or open the video download page.'
                    );
                  }}
                  className="w-full h-full object-contain bg-black"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#E9DFC9]/55 border border-[#D5C8AF] rounded-lg px-4 py-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#2A3324] text-[#C9A86A]">
                      {selectedVideo.language}
                    </span>
                    <span className="text-xs font-medium text-[#76543B]">
                      {selectedVideo.durationLabel}
                    </span>
                  </div>
                  <p className="text-xs text-[#2A3324]/85 mt-1">{selectedVideo.description}</p>
                </div>
                <a
                  href={selectedVideo.downloadUrl}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold bg-[#2A3324] text-[#F5EFE6] hover:bg-[#3B4632] transition-colors whitespace-nowrap"
                >
                  Download Page
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
