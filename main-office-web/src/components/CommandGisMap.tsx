import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { getStatusLabel } from './Badges';
import type { ComplaintSummary, Ward } from '../types/api';

interface CommandGisMapProps {
  wards: Ward[];
  complaints: ComplaintSummary[];
  onSelectComplaint: (complaintId: string) => void;
  heightClass?: string;
}

function getMarkerPalette(complaint: ComplaintSummary): {
  fill: string;
  ring: string;
  pulse: boolean;
  label: string;
} {
  const band = (complaint.priority_band || 'MEDIUM').toUpperCase();
  if (band === 'URGENT' || band === 'CRITICAL' || complaint.is_emergency) {
    return { fill: '#dc2626', ring: 'rgba(220,38,38,0.28)', pulse: true, label: 'URGENT' };
  }
  if (band === 'MEDIUM' || band === 'HIGH') {
    return { fill: '#d97706', ring: 'rgba(217,119,6,0.25)', pulse: false, label: 'MEDIUM' };
  }
  return { fill: '#16a34a', ring: 'rgba(22,163,74,0.24)', pulse: false, label: 'LOW' };
}

function createComplaintIcon(complaint: ComplaintSummary): L.DivIcon {
  const palette = getMarkerPalette(complaint);
  const pulseSpan = palette.pulse
    ? `<span style="position:absolute;inset:-4px;border-radius:9999px;background:${palette.ring};animation:ping 1.6s cubic-bezier(0,0,0.2,1) infinite;"></span>`
    : `<span style="position:absolute;inset:-3px;border-radius:9999px;background:${palette.ring};"></span>`;

  return L.divIcon({
    className: 'command-complaint-marker',
    html: `
      <div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
        ${pulseSpan}
        <span style="position:relative;width:16px;height:16px;border-radius:9999px;background:${palette.fill};border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.4);"></span>
      </div>
    `,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -12],
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function CommandGisMap({
  wards,
  complaints,
  onSelectComplaint,
  heightClass = 'h-[560px]',
}: CommandGisMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const wardsLayerRef = useRef<L.FeatureGroup | null>(null);
  const markersLayerRef = useRef<L.FeatureGroup | null>(null);
  const onSelectRef = useRef(onSelectComplaint);
  onSelectRef.current = onSelectComplaint;

  // Initialize Leaflet map and attach ResizeObserver to prevent grey/clipped tiles on layout toggle
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [13.025, 80.245],
      zoom: 12,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    wardsLayerRef.current = L.featureGroup().addTo(map);
    markersLayerRef.current = L.featureGroup().addTo(map);
    mapRef.current = map;

    let rafId = window.requestAnimationFrame(() => {
      map.invalidateSize({ animate: false });
    });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(() => {
          mapRef.current?.invalidateSize({ animate: false });
        });
      });
      resizeObserver.observe(el);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      wardsLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Render ward polygons & color-coded complaint markers
  useEffect(() => {
    const map = mapRef.current;
    const wardsGroup = wardsLayerRef.current;
    const markersGroup = markersLayerRef.current;
    if (!map || !wardsGroup || !markersGroup) return;

    wardsGroup.clearLayers();
    markersGroup.clearLayers();

    wards.forEach((ward) => {
      if (!ward.boundary_geojson) return;
      L.geoJSON(ward.boundary_geojson as unknown as GeoJSON.GeoJsonObject, {
        style: {
          color: '#4338ca',
          weight: 2,
          fillColor: '#6366f1',
          fillOpacity: 0.1,
          dashArray: '5 4',
        },
        onEachFeature: (_feature, layer) => {
          layer.bindTooltip(
            `Ward ${ward.ward_number}: ${ward.name} (${ward.municipality_code})`,
            { sticky: true, className: 'command-ward-tooltip' }
          );
          layer.bindPopup(
            `<div style="font-family:'Plus Jakarta Sans',Inter,sans-serif;font-size:12px;">
              <div style="font-weight:800;color:#312e81;">Ward ${ward.ward_number} — ${escapeHtml(ward.name)}</div>
              <div style="color:#475569;margin-top:2px;">${escapeHtml(ward.municipality_name)} • ${escapeHtml(ward.zone_name)}</div>
            </div>`
          );
          layer.on('mouseover', () => (layer as L.Path).setStyle({ fillOpacity: 0.22, weight: 2.5 }));
          layer.on('mouseout', () => (layer as L.Path).setStyle({ fillOpacity: 0.1, weight: 2 }));
        },
      }).addTo(wardsGroup);
    });

    complaints.forEach((c) => {
      if (c.latitude == null || c.longitude == null) return;
      const palette = getMarkerPalette(c);
      const marker = L.marker([c.latitude, c.longitude], {
        icon: createComplaintIcon(c),
      });

      const popupEl = document.createElement('div');
      popupEl.style.minWidth = '230px';
      popupEl.innerHTML = `
        <div style="font-family:'Plus Jakarta Sans',Inter,sans-serif;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
            <span style="font-family:monospace;font-weight:800;font-size:12px;color:#312e81;">${escapeHtml(c.ticket_no)}</span>
            <span style="background:${palette.fill};color:#fff;font-weight:800;font-size:10px;padding:2px 8px;border-radius:9999px;">
              ${palette.label} (${Number(c.priority_score).toFixed(0)})
            </span>
          </div>
          <div style="font-weight:700;font-size:13px;color:#0f172a;line-height:1.35;margin-bottom:4px;">
            ${escapeHtml(c.title)}
          </div>
          <div style="font-size:11px;color:#475569;margin-bottom:8px;">
            Status: <strong>${escapeHtml(getStatusLabel(c.status))}</strong><br/>
            ${c.ward_number ? `Ward ${c.ward_number} (${escapeHtml(c.ward_name || '')})` : escapeHtml(c.municipality_name || 'Unrouted')}
          </div>
          <a href="/complaints/${encodeURIComponent(c.id)}" data-open-complaint="${escapeHtml(c.id)}"
             style="display:inline-flex;align-items:center;justify-content:center;width:100%;background:#4f46e5;color:#ffffff;font-weight:700;font-size:12px;padding:7px 10px;border-radius:8px;text-decoration:none;">
            Open Incident Triage →
          </a>
        </div>
      `;

      const linkEl = popupEl.querySelector('a[data-open-complaint]');
      linkEl?.addEventListener('click', (evt) => {
        evt.preventDefault();
        onSelectRef.current(c.id);
      });

      marker.bindPopup(popupEl);
      marker.addTo(markersGroup);
    });

    map.invalidateSize({ animate: false });

    const combined = L.featureGroup([wardsGroup, markersGroup]);
    if (markersGroup.getLayers().length > 0) {
      const mBounds = markersGroup.getBounds();
      if (mBounds.isValid()) {
        map.fitBounds(mBounds.pad(0.22), { maxZoom: 14 });
        return;
      }
    }
    if (combined.getLayers().length > 0) {
      const bounds = combined.getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds.pad(0.15), { maxZoom: 13 });
      }
    }
  }, [wards, complaints]);

  const geocodedCount = complaints.filter((c) => c.latitude != null && c.longitude != null).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs shadow-sm">
        <div className="flex flex-wrap items-center gap-3.5">
          <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
            <span className="h-3 w-3 rounded-full bg-red-600 ring-2 ring-red-200" />
            URGENT (≥ 75)
          </span>
          <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
            <span className="h-3 w-3 rounded-full bg-amber-600 ring-2 ring-amber-200" />
            MEDIUM (40–74)
          </span>
          <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
            <span className="h-3 w-3 rounded-full bg-emerald-600 ring-2 ring-emerald-200" />
            LOW (&lt; 40)
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700">
            <span className="h-3 w-3 rounded border border-dashed border-indigo-600 bg-indigo-100" />
            Ward Boundaries ({wards.length} — click polygon for details)
          </span>
        </div>
        <div className="font-semibold text-slate-500">
          <span className="text-slate-900">{geocodedCount}</span> of{' '}
          <span className="text-slate-900">{complaints.length}</span> pinned
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
        <div ref={containerRef} className={`w-full ${heightClass}`} />
      </div>
    </div>
  );
}
