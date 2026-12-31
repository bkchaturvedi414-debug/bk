import React, { useEffect, useState } from 'react';
import { Check, ChevronLeft, X } from 'lucide-react';
import type { Campaign } from '../types/ads';
import { AdCreativeVisual } from './AdCreativeVisual';
import { BottomSheet } from './BottomSheet';
import { FloatingSwirlButton, MonitorMiniIcon } from './MetaIcons';

interface EditAdCreativeScreenProps {
  campaign: Campaign;
  onBack: () => void;
  onPreviewAd?: () => void;
  onPublish: (patch: {
    headline: string;
    primaryText: string;
    destinationUrl: string;
    ctaLabel: string;
    aiDisclosure: boolean;
    websiteOptions: string[];
  }) => void;
}

const CTA_OPTIONS = [
  'Shop now',
  'Book now',
  'Listen now',
  'Learn more',
  'Sign up',
  'Subscribe',
  'Contact us',
  'Download',
  'Watch more',
];

export const EditAdCreativeScreen: React.FC<EditAdCreativeScreenProps> = ({
  campaign,
  onBack,
  onPreviewAd,
  onPublish,
}) => {
  const { creative } = campaign;
  const [isLoading, setIsLoading] = useState(true);
  const [aiDisclosure, setAiDisclosure] = useState(Boolean(creative.aiDisclosure));
  const [headline, setHeadline] = useState(
    creative.headline ?? (creative.primaryText || 'Get click and join')
  );
  const [primaryText, setPrimaryText] = useState(creative.primaryText || '');

  const initialWebsites = Array.from(
    new Set(
      [creative.destinationUrl, ...(creative.websiteOptions || [])]
        .map((u) => u?.trim())
        .filter((u): u is string => Boolean(u))
    )
  );

  const [websiteList, setWebsiteList] = useState<string[]>(initialWebsites);
  const [selectedWebsite, setSelectedWebsite] = useState<string>(
    creative.destinationUrl || initialWebsites[0] || ''
  );
  const [addingWebsite, setAddingWebsite] = useState(false);
  const [newWebsiteInput, setNewWebsiteInput] = useState('');
  const [ctaLabel, setCtaLabel] = useState<string>(creative.ctaLabel || 'Learn more');
  const [showAllCtas, setShowAllCtas] = useState<boolean>(
    () => !CTA_OPTIONS.slice(0, 4).includes(creative.ctaLabel || 'Learn more')
  );
  const [aiInfoOpen, setAiInfoOpen] = useState(false);
  const [creativeSummaryOpen, setCreativeSummaryOpen] = useState(false);

  // Brief Meta-style loading spinner matching transition before Edit ad creative appears
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setIsLoading(false);
    }, 320);
    return () => window.clearTimeout(timer);
  }, []);

  const handleConfirmNewWebsite = () => {
    const raw = newWebsiteInput.trim();
    if (!raw) {
      setAddingWebsite(false);
      return;
    }
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    setWebsiteList((prev) => (prev.includes(normalized) ? prev : [...prev, normalized]));
    setSelectedWebsite(normalized);
    setNewWebsiteInput('');
    setAddingWebsite(false);
  };

  const handlePublish = () => {
    let finalWebsite = selectedWebsite.trim();
    let finalList = websiteList;
    if (addingWebsite && newWebsiteInput.trim()) {
      const raw = newWebsiteInput.trim();
      finalWebsite = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      finalList = finalList.includes(finalWebsite) ? finalList : [...finalList, finalWebsite];
    }

    onPublish({
      headline: headline.trim(),
      primaryText: primaryText.trim(),
      destinationUrl: finalWebsite || creative.destinationUrl,
      ctaLabel,
      aiDisclosure,
      websiteOptions: finalList,
    });
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-white">
        <div className="w-[34px] h-[34px] rounded-full border-[3px] border-[#e4e6eb] border-t-[#1868db] animate-spin" />
      </div>
    );
  }

  const remainingHeadlineChars = Math.max(0, 255 - headline.length);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#f0f2f5] relative">
      {/* Top Header matching Screenshot 1 (Edit ad creative) */}
      <header className="shrink-0 bg-white px-2.5 py-2.5 flex items-center gap-2.5 border-b border-[#e4e6eb]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to campaign details"
          className="w-9 h-9 -ml-1 rounded-full flex items-center justify-center text-[#1c1e21] hover:bg-black/5 shrink-0"
        >
          <ChevronLeft className="w-[22px] h-[22px] stroke-[2]" />
        </button>

        <div className="w-[38px] h-[38px] rounded-[6px] overflow-hidden border border-black/10 shrink-0">
          <AdCreativeVisual creative={creative} size="thumb" />
        </div>

        <div className="min-w-0 flex-1">
          <h1 className="text-[17px] font-semibold text-[#1c1e21] leading-tight truncate">
            Edit ad creative
          </h1>
          <div className="flex items-center gap-1.5 text-[13px] text-[#4b4f56] mt-0.5 truncate">
            <MonitorMiniIcon className="w-[14px] h-[14px] shrink-0 text-[#4b4f56]" />
            <span className="truncate">{campaign.name}</span>
          </div>
        </div>
      </header>

      {/* Scrollable Sections */}
      <div className="flex-1 overflow-y-auto no-scrollbar pb-16">
        {/* AI Transparency Block */}
        <div className="bg-white px-4 py-3.5 border-b border-[#e4e6eb]">
          <div className="flex items-start justify-between gap-3">
            <span className="text-[15.5px] text-[#1c1e21] leading-snug">
              Ad includes media created or edited with AI
            </span>
            <button
              type="button"
              role="checkbox"
              aria-checked={aiDisclosure}
              aria-label="Ad includes media created or edited with AI"
              onClick={() => setAiDisclosure((v) => !v)}
              className={`w-[20px] h-[20px] mt-0.5 rounded-[3px] border-[1.8px] flex items-center justify-center shrink-0 transition-colors ${
                aiDisclosure
                  ? 'bg-[#1868db] border-[#1868db] text-white'
                  : 'border-[#65676b] bg-white'
              }`}
            >
              {aiDisclosure && <Check className="w-3.5 h-3.5 stroke-[2.6]" />}
            </button>
          </div>
          <p className="text-[13px] text-[#65676b] mt-1.5 leading-snug">
            Checking this box may add an AI info label to your ad.
          </p>
          <button
            type="button"
            onClick={() => setAiInfoOpen(true)}
            className="text-[13.5px] text-[#1868db] mt-1 font-normal"
          >
            About AI transparency
          </button>
        </div>

        {/* HEADLINE Section */}
        <div className="px-4 pt-4 pb-2 flex items-center justify-between">
          <span className="text-[13px] font-semibold tracking-wide text-[#3b3d40] uppercase">
            HEADLINE
          </span>
          <span className="text-[13px] font-medium text-[#1868db] tabular-nums">
            {remainingHeadlineChars}
          </span>
        </div>
        <div className="bg-white px-4 py-3.5 flex items-center justify-between gap-2.5">
          <input
            type="text"
            maxLength={255}
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            placeholder="Enter headline..."
            className="flex-1 text-[15.5px] text-[#1c1e21] placeholder:text-[#8a8d91] bg-transparent focus:outline-none min-w-0"
          />
          {headline.length > 0 && (
            <button
              type="button"
              onClick={() => setHeadline('')}
              aria-label="Clear headline"
              className="w-5 h-5 rounded-full border border-[#8a8d91] flex items-center justify-center text-[#65676b] shrink-0"
            >
              <X className="w-3 h-3 stroke-[2.2]" />
            </button>
          )}
        </div>

        {/* PRIMARY TEXT Section */}
        <div className="px-4 pt-4 pb-2">
          <span className="text-[13px] font-semibold tracking-wide text-[#3b3d40] uppercase">
            PRIMARY TEXT
          </span>
        </div>
        <div className="bg-white px-4 py-3.5 flex items-start justify-between gap-2.5 min-h-[82px]">
          <textarea
            rows={2}
            value={primaryText}
            onChange={(e) => setPrimaryText(e.target.value)}
            placeholder="Enter primary text..."
            className="flex-1 text-[15.5px] text-[#1c1e21] placeholder:text-[#8a8d91] bg-transparent resize-none focus:outline-none leading-snug min-w-0"
          />
          {primaryText.length > 0 && (
            <button
              type="button"
              onClick={() => setPrimaryText('')}
              aria-label="Clear primary text"
              className="w-5 h-5 mt-0.5 rounded-full border border-[#8a8d91] flex items-center justify-center text-[#65676b] shrink-0"
            >
              <X className="w-3 h-3 stroke-[2.2]" />
            </button>
          )}
        </div>

        {/* WEBSITE Section */}
        <div className="px-4 pt-4 pb-2">
          <span className="text-[13px] font-semibold tracking-wide text-[#3b3d40] uppercase">
            WEBSITE
          </span>
        </div>
        <div className="bg-white divide-y divide-[#eef0f3]">
          {websiteList.map((url) => {
            const isSelected = selectedWebsite === url && !addingWebsite;
            return (
              <button
                key={url}
                type="button"
                onClick={() => {
                  setAddingWebsite(false);
                  setSelectedWebsite(url);
                }}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left"
              >
                <span className="text-[15.5px] font-semibold text-[#1c1e21] truncate min-w-0">
                  {url}
                </span>
                <span
                  className={`w-[22px] h-[22px] rounded-full border-2 flex items-center justify-center shrink-0 ${
                    isSelected ? 'border-[#1868db]' : 'border-[#65676b]'
                  }`}
                >
                  {isSelected && <span className="w-[11px] h-[11px] rounded-full bg-[#1868db]" />}
                </span>
              </button>
            );
          })}

          {!addingWebsite ? (
            <button
              type="button"
              onClick={() => setAddingWebsite(true)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left"
            >
              <span className="text-[15.5px] text-[#65676b]">Add new website...</span>
              <span className="w-[22px] h-[22px] rounded-full border-2 border-[#65676b] shrink-0" />
            </button>
          ) : (
            <div className="px-4 py-3 flex items-center gap-2">
              <input
                type="url"
                value={newWebsiteInput}
                onChange={(e) => setNewWebsiteInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleConfirmNewWebsite();
                  }
                }}
                placeholder="https://example.com"
                className="flex-1 h-9 px-3 rounded-lg border border-[#1868db] text-[14.5px] text-[#1c1e21] focus:outline-none min-w-0"
                autoFocus
              />
              <button
                type="button"
                onClick={handleConfirmNewWebsite}
                className="h-9 px-3.5 rounded-lg bg-[#1868db] text-white text-[13px] font-medium shrink-0"
              >
                Add
              </button>
            </div>
          )}
        </div>

        {/* CALL TO ACTION Section */}
        <div className="px-4 pt-4 pb-2">
          <span className="text-[13px] font-semibold tracking-wide text-[#3b3d40] uppercase">
            CALL TO ACTION
          </span>
        </div>
        <div className="bg-white divide-y divide-[#eef0f3]">
          {(showAllCtas ? CTA_OPTIONS : CTA_OPTIONS.slice(0, 4)).map((option) => {
            const isSelected = ctaLabel === option;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setCtaLabel(option)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left"
              >
                <span className="text-[15.5px] font-semibold text-[#1c1e21]">{option}</span>
                <span
                  className={`w-[22px] h-[22px] rounded-full border-2 flex items-center justify-center shrink-0 ${
                    isSelected ? 'border-[#1868db]' : 'border-[#65676b]'
                  }`}
                >
                  {isSelected && <span className="w-[11px] h-[11px] rounded-full bg-[#1868db]" />}
                </span>
              </button>
            );
          })}
          {!showAllCtas && (
            <button
              type="button"
              onClick={() => setShowAllCtas(true)}
              aria-label="Show more call to action options"
              className="w-full py-2.5 flex items-center justify-center text-[#4b4f56] text-[20px] leading-none tracking-[0.2em] hover:bg-black/[0.02]"
            >
              •••
            </button>
          )}
        </div>

        {/* Preview ad link button matching reference video */}
        {onPreviewAd && (
          <div className="bg-white mt-3 border-y border-[#e4e6eb] mb-4">
            <button
              type="button"
              onClick={onPreviewAd}
              className="w-full py-3.5 px-4 text-left text-[15px] font-medium text-[#1868db] hover:bg-black/[0.02]"
            >
              Preview ad
            </button>
          </div>
        )}
      </div>

      {/* Sticky Bottom Publish Button */}
      <div className="shrink-0 bg-white border-t border-[#e4e6eb] px-4 py-2.5">
        <button
          type="button"
          onClick={handlePublish}
          className="w-full h-[42px] rounded-[6px] bg-[#1868db] hover:bg-[#155bc2] active:scale-[0.99] text-white text-[15px] font-medium transition-transform"
        >
          Publish
        </button>
      </div>

      {/* Floating Swirl Button above Publish footer matching screenshot */}
      <FloatingSwirlButton
        onClick={() => setCreativeSummaryOpen(true)}
        ariaLabel="Ad creative summary"
        positionClass="right-3.5 bottom-[74px]"
      />

      <BottomSheet
        open={creativeSummaryOpen}
        onClose={() => setCreativeSummaryOpen(false)}
        title="Ad creative summary"
      >
        <div className="px-5 py-2 space-y-3 text-[13.5px] text-[#4b4f56]">
          <div className="rounded-lg bg-[#f4f6f9] p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#65676b]">Campaign</span>
              <span className="font-medium text-[#1c1e21] truncate max-w-[65%]">
                {campaign.name}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#65676b]">Headline</span>
              <span className="font-medium text-[#1c1e21] truncate max-w-[65%]">
                {headline.trim() || 'Not set'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#65676b]">Call to action</span>
              <span className="font-medium text-[#1c1e21]">{ctaLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#65676b]">Destination</span>
              <span className="font-medium text-[#1c1e21] truncate max-w-[65%]">
                {selectedWebsite || creative.destinationUrl || 'Not set'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#65676b]">AI label</span>
              <span className="font-medium text-[#1c1e21]">
                {aiDisclosure ? 'On' : 'Off'}
              </span>
            </div>
          </div>
          {onPreviewAd && (
            <button
              type="button"
              onClick={() => {
                setCreativeSummaryOpen(false);
                onPreviewAd();
              }}
              className="w-full h-10 rounded-[6px] bg-[#1868db] text-white text-[14px] font-medium"
            >
              Preview ad
            </button>
          )}
        </div>
      </BottomSheet>

      <BottomSheet
        open={aiInfoOpen}
        onClose={() => setAiInfoOpen(false)}
        title="About AI transparency"
      >
        <div className="px-5 py-2 space-y-2.5 text-[13.5px] text-[#4b4f56] leading-relaxed">
          <p>
            Advertisers are required to disclose when a photorealistic image or video in an ad was
            created or significantly altered using AI tools.
          </p>
          <p>
            When checked, Meta may display an AI info label alongside your ad placement.
          </p>
        </div>
      </BottomSheet>
    </div>
  );
};
