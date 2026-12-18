import { useEffect, useState } from 'react';
import { WEEKS_PER_YEAR } from '../utils/utils';
import { Marker, Tooltip } from 'react-leaflet';
import L from 'leaflet';
import { useSelector } from 'react-redux';
import { RootState } from '../store/store';
import { fetchOutbreaks, OutbreakType } from '../store/slices/outbreaksSlice';
import { AppDispatch } from '../store/store'

type GeoLocation = [number, number];

// Weeks before the selected week (0 = selected week) or 'after_selected'
type OutbreakAge = number | 'after_selected';

type outMarker = {
  geoLoc: GeoLocation;
  confirmedDay: number; // days since epoch
  isFromLastYear: boolean;
  isRecent: boolean;
  week: number;
  label: string;
  age?: OutbreakAge;
};

const FADE_WEEKS = 15; // color fades from deep to pale over this many weeks
const OUTBREAK_ICON_SIZE = 9;

// Makes confirmation date linked to ordering, so newer is on top.
const Z_OFFSET_PER_DAY = 10000;

// Scale
const DEEP_COLOR = '#007a68'; 
const PALE_COLOR = '#4fae9c';  
const DEEP_OPACITY = 0.95;
const PALE_OPACITY = 0.5;
const HOLLOW_STROKE_OPACITY = 0.65;

// Marker shapes
const SHAPES: Record<OutbreakType, (attrs: string) => string> = {
  poultry: attrs => `<circle cx="5" cy="5" r="4.5" ${attrs}/>`,
  bovine: attrs => `<polygon points="5,0.7 10,9.3 0,9.3" ${attrs}/>`,
  wild_birds: attrs => `<polygon points="5,0 10,5 5,10 0,5" ${attrs}/>`,
};

const hexToRgb = (hex: string) => [16, 8, 0].map(shift => (parseInt(hex.slice(1), 16) >> shift) & 255);

// Fill color and opacity for an outbreak based on distance from selected week
function ageFill(weeksBefore: number): { color: string; opacity: number } {
  const t = Math.min(1, Math.max(0, weeksBefore / FADE_WEEKS));
  const pale = hexToRgb(PALE_COLOR);
  const [r, g, b] = hexToRgb(DEEP_COLOR).map((deep, i) => Math.round(deep + (pale[i] - deep) * t));
  return { color: `rgb(${r},${g},${b})`, opacity: DEEP_OPACITY + (PALE_OPACITY - DEEP_OPACITY) * t };
}

// Legend bar gradient
const FADE_GRADIENT_CSS = `linear-gradient(to bottom, ${Array.from({ length: FADE_WEEKS + 1 }, (_, w) => {
  const { color, opacity } = ageFill(w);
  return color.replace('rgb(', 'rgba(').replace(')', `,${opacity.toFixed(2)})`);
}).join(', ')})`;

// Data-URL SVG for a marker
function outbreakIconUrl(type: OutbreakType, age: OutbreakAge): string {
  const svg = age === 'after_selected'
    // padded viewBox so the outline isn't clipped
    ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 12 12">${SHAPES[type](
        `fill="none" stroke="${DEEP_COLOR}" stroke-opacity="${HOLLOW_STROKE_OPACITY}" stroke-width="1.2" stroke-linejoin="round"`)}</svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${SHAPES[type](
        `fill="${ageFill(age).color}" fill-opacity="${ageFill(age).opacity.toFixed(2)}"`)}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const MAX_OUTBREAK_ICON_SIZE = 18;
const PX_PER_ICON_PX = 160; // 1440px wide -> 9px icon, 1920px -> 12px, 2560px -> 16px

function iconSizeForWidth(width: number) {
  const size = Math.round(width / PX_PER_ICON_PX);
  return Math.min(MAX_OUTBREAK_ICON_SIZE, Math.max(OUTBREAK_ICON_SIZE, size));
}

/** Outbreak icon size in px, scaled with the window width. */
export function useOutbreakIconSize() {
  const [size, setSize] = useState(() => iconSizeForWidth(window.innerWidth));

  useEffect(() => {
    const onResize = () => setSize(iconSizeForWidth(window.innerWidth));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return size;
}

export function outbreakIcon(type: OutbreakType, age: OutbreakAge, size = OUTBREAK_ICON_SIZE) {
  const style = `width: ${size}px; height: ${size}px; object-fit: contain; display: block;`;

  return L.divIcon({
    html: `<img src="${outbreakIconUrl(type, age)}" style="${style}" alt="" />`,
    iconSize: [size, size],
    className: ''
  });
}

/*
 * Timeline only covers the current year, but outbreaks are rolling.
 * Need to compare the selected week, express the marker's week
 * */
function weekOnCurrentTimeline(marker: outMarker): number {
  return marker.isFromLastYear ? marker.week - WEEKS_PER_YEAR : marker.week;
}

function selectedOutbreaks(markers: outMarker[], week: number, type: 'recent' | 'historic'): outMarker[] {
  return markers
    .filter(marker => (type === 'recent' ? marker.isRecent : !marker.isRecent))
    .sort((a, b) => a.confirmedDay - b.confirmedDay) // oldest first, so newest is drawn last (on top)
    .map(marker => {
      let age: OutbreakAge = FADE_WEEKS; // Historic: always the palest color

      if (marker.isRecent) {
        const markerWeek = weekOnCurrentTimeline(marker);
        age = markerWeek > week ? 'after_selected' : Math.min(FADE_WEEKS, week - markerWeek);
      }

      return { ...marker, age };
    });
}

export function OutbreakMarkersForType(props: { outbreakType: OutbreakType, week: number, markerType: 'recent' | 'historic' }) {
  const { outbreakType, week, markerType } = props;
  const show = useSelector((state: RootState) =>
    markerType === 'recent'
      ? state.map.showRecentOutbreaks[outbreakType]
      : state.map.showHistoricOutbreaks[outbreakType]
  );

  const iconSize = useOutbreakIconSize();

  const EMPTY_ARRAY: any[] = [];
  const markers = useSelector((state: RootState) =>
    state.outbreaks[outbreakType]?.data || EMPTY_ARRAY
  );

  if (!show || !markers.length) return null;

  const filteredMarkers = selectedOutbreaks(markers, week, markerType);

  return (
    <>
      {filteredMarkers.map((marker, i) => (
        // @ts-ignore
        <Marker icon={outbreakIcon(outbreakType, marker.age!, iconSize)}
          position={marker.geoLoc}
          key={i}
          zIndexOffset={marker.confirmedDay * Z_OFFSET_PER_DAY}
          pane={markerType === "recent" ? "recentPane" : "historicPane"}
        >
          <Tooltip> {marker.label} </Tooltip>
        </Marker>
      ))}
    </>
  );
}


const OUTBREAK_TYPES: OutbreakType[] = ['poultry', 'bovine', 'wild_birds'];

export function OutbreakMarkers() {
  const showRecentOutbreaks = useSelector((state: RootState) => state.map.showRecentOutbreaks);
  const showHistoricOutbreaks = useSelector((state: RootState) => state.map.showHistoricOutbreaks);
  const week = useSelector((state: RootState) => state.timeline.week);

  return (
    <>
      {OUTBREAK_TYPES.map((type) =>
        showRecentOutbreaks[type] ? (
          <OutbreakMarkersForType
            key={`${type}-recent`}
            outbreakType={type}
            week={week}
            markerType="recent"
          />
        ) : null
      )}
      {OUTBREAK_TYPES.map((type) =>
        showHistoricOutbreaks[type] ? (
          <OutbreakMarkersForType
            key={`${type}-historic`}
            outbreakType={type}
            week={week}
            markerType="historic"
          />
        ) : null
      )}
    </>
  );
}

/**
 * Dispatches fetchOutbreaks for all outbreak types.
 * Can be called in a useEffect or by event.
 */
export function loadOutbreaks(dispatch: AppDispatch) {
  OUTBREAK_TYPES.forEach(type => dispatch(fetchOutbreaks(type)));
}

export function OutbreakLegend() {
  const showRecentOutbreaks = useSelector((state: RootState) => state.map.showRecentOutbreaks);
  const showHistoricOutbreaks = useSelector((state: RootState) => state.map.showHistoricOutbreaks);
  const iconSize = useOutbreakIconSize();

  // If none enabled, hide legend
  const hasAnyEnabled = OUTBREAK_TYPES.some(type => showRecentOutbreaks[type] || showHistoricOutbreaks[type]);
  if (!hasAnyEnabled) return null;

  const LABELS: Record<OutbreakType, string> = {
    poultry: "Poultry",
    bovine: "Bovine",
    wild_birds: "Wild birds"
  };

  function LegendIcon({ type, age, size = iconSize, marginRight = 8 }: { type: OutbreakType; age: OutbreakAge; size?: number; marginRight?: number }) {
    return (
      <img
        src={outbreakIconUrl(type, age)}
        alt=""
        style={{ width: size, height: size, objectFit: 'contain', marginRight }}
      />
    );
  }

  return (
    <div
      className="OutbreakLegend"
      style={{
        background: 'rgba(38, 40, 44, 0.6)',
        color: '#f1f3f5',
        borderRadius: 10,
        padding: '6px 10px',
        fontSize: 12,
        maxWidth: '240px',
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
      }}
    >
      <div style={{ fontWeight: 'bold', textAlign: 'center' }}>Outbreaks</div>

      {OUTBREAK_TYPES.map(type =>
        (showRecentOutbreaks[type] || showHistoricOutbreaks[type]) && (
          <div key={type}>
            <div style={{ fontSize: 12, fontWeight: 500, marginBottom: 2 }}>
              {LABELS[type]}
            </div>
            {showRecentOutbreaks[type] && (
              <>
                <div style={{ display: 'flex', alignItems: 'stretch', gap: 8 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                    <LegendIcon type={type} age={0} marginRight={0} />
                    <div style={{ width: 4, flex: 1, minHeight: 28, borderRadius: 2, background: FADE_GRADIENT_CSS }} />
                    <LegendIcon type={type} age={FADE_WEEKS} marginRight={0} />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <span>Selected week</span>
                    <span>{FADE_WEEKS}+ weeks before</span>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <LegendIcon type={type} age="after_selected" /> <span>After selected week</span>
                </div>
              </>
            )}
            {showHistoricOutbreaks[type] && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <LegendIcon type={type} age={FADE_WEEKS} /> <span>Historic (older than 12 months)</span>
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
}
