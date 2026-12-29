import React from 'react';
import {
  Activity,
  Database,
  FileSpreadsheet,
  LayoutDashboard,
  PieChart,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { PageId } from '../data/sampleData';
import { DatasetRecord } from '../data/universalEngine';

interface SidebarProps {
  activePage: PageId;
  onSelectPage: (page: PageId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  datasets: DatasetRecord[];
  activeDataset: DatasetRecord;
  onSelectDataset: (datasetId: string) => void;
}

const NAV_ITEMS: { id: PageId; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Executive Dashboard', icon: LayoutDashboard },
  { id: 'data-management', label: 'Data Management', icon: Database },
  { id: 'rfm-analysis', label: 'RFM Analytics', icon: SlidersHorizontal },
  { id: 'segmentation', label: 'Customer Segmentation', icon: PieChart },
  { id: 'customer-analytics', label: 'Customer 360°', icon: Users },
  { id: 'predictive-analytics', label: 'Predictive Analytics', icon: Activity },
  { id: 'retention-marketing', label: 'Retention & Marketing', icon: Sparkles },
  { id: 'reports-settings', label: 'Reports & Settings', icon: FileSpreadsheet },
  { id: 'account-admin', label: 'Account & Admin', icon: UserCheck },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onSelectPage,
  mobileOpen,
  onCloseMobile,
  datasets,
  activeDataset,
  onSelectDataset,
}) => {
  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#343B27] text-[#F8F4E9] flex flex-col border-r border-[#2A301F] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-6 pt-6 pb-5 border-b border-[#4E563C]/70 flex items-start justify-between">
          <div>
            <div className="font-heading text-2xl font-bold tracking-tight text-[#F8F4E9] whitespace-nowrap">
              Customer360 AI
            </div>
            <div className="text-xs text-[#D5C8AF] mt-1">
              RFM &amp; Predictive Intelligence
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-[#D5C8AF] hover:text-white"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-3.5 border-b border-[#4E563C]/50 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[#D5C8AF]">
              {activeDataset.isSyntheticDemo
                ? 'SYNTHETIC DEMO'
                : activeDataset.isDemo
                ? 'DEMO DATA'
                : 'USER-UPLOADED'}
            </span>
            <span className="text-[#A58A5A] font-medium">
              {activeDataset.currencyCode ?? 'Currency Unset'}
            </span>
          </div>
          <div className="font-medium text-[#F8F4E9] truncate" title={activeDataset.filename}>
            {activeDataset.filename}
          </div>
          {datasets.length > 1 && (
            <select
              aria-label="Switch active dataset"
              value={activeDataset.id}
              onChange={(e) => onSelectDataset(e.target.value)}
              className="w-full bg-[#4E563C] border border-[#78836A]/60 rounded px-2 py-1 text-xs text-[#F8F4E9] focus:outline-none"
            >
              {datasets.map((ds) => (
                <option key={ds.id} value={ds.id}>
                  {ds.isDemo ? '[DEMO] ' : '[UPLOAD] '}
                  {ds.filename}
                </option>
              ))}
            </select>
          )}
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectPage(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors text-left whitespace-nowrap ${
                  isActive
                    ? 'bg-[#4E563C] text-[#F8F4E9]'
                    : 'text-[#D5C8AF] hover:bg-[#4E563C]/60 hover:text-[#F8F4E9]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0 text-[#A58A5A]" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="px-6 py-4 border-t border-[#4E563C]/60 text-xs text-[#D5C8AF]">
          <div>Universal Dataset Engine v3.0</div>
          <div className="mt-0.5 opacity-80">Python/Streamlit backend in /app.py</div>
        </div>
      </aside>
    </>
  );
};
