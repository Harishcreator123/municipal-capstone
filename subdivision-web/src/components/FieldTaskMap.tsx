import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { ComplaintSummary, Ward } from '../types/api';

interface FieldTaskMapProps {
  tasks: ComplaintSummary[];
  wards?: Ward[];
  onSelectTask?: (taskId: string) => void;
  heightClass?: string;
  showLegend?: boolean;
}

function getMarkerPalette(task: ComplaintSummary): {
  fill: string;
  ring: string;
  pulse: boolean;
  label: string;
} {
  const band = (task.priority_band || 'MEDIUM').toUpperCase();
  if (band === 'URGENT' || band === 'CRITICAL' || task.is_emergency) {
    return { fill: '#dc2626', ring: 'rgba(220,38,38,0.28)', pulse: true, label: 'URGENT' };
  }
  if (band === 'MEDIUM' || band === 'HIGH') {
    return { fill: '#d97706', ring: 'rgba(217,119,6,0.25)', pulse: false, label: 'MEDIUM' };
  }
  return { fill: '#059669', ring: 'rgba(5,150,105,0.25)', pulse: false, label: 'LOW' };
}

function createTaskIcon(task: ComplaintSummary): L.DivIcon {
  const palette = getMarkerPalette(task);
  const halo = palette.pulse
    ? `<span style="position:absolute;inset:-4px;border-radius:9999px;background:${palette.ring};animation:ping 1.6s cubic-bezier(0,0,0.2,1) infinite;"></span>`
    : `<span style="position:absolute;inset:-3px;border-radius:9999px;background:${palette.ring};"></span>`;

  return L.divIcon({
    className: 'field-task-pin',
    html: `
      <div style="position:relative;width:26px;height:26px;display:flex;align-items:center;justify-content:center;">
        ${halo}
        <span style="position:relative;width:16px;height:16px;border-radius:9999px;background:${palette.fill};border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.4);"></span>
      </div>
    `,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -13],
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function FieldTaskMap({
  tasks,
  wards = [],
  onSelectTask,
  heightClass = 'h-[480px]',
  showLegend = true,
}: FieldTaskMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const wardsLayerRef = useRef<L.FeatureGroup | null>(null);
  const markersLayerRef = useRef<L.FeatureGroup | null>(null);
  const onSelectRef = useRef(onSelectTask);
  onSelectRef.current = onSelectTask;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const firstGeo = tasks.find((t) => t.latitude != null && t.longitude != null);
    const initialCenter: [number, number] =
      firstGeo && firstGeo.latitude != null && firstGeo.longitude != null
        ? [firstGeo.latitude, firstGeo.longitude]
        : [13.04, 80.2337];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: tasks.length === 1 ? 16 : 13,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    wardsLayerRef.current = L.featureGroup().addTo(map);
    markersLayerRef.current = L.featureGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      wardsLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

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
          color: '#047857',
          weight: 2,
          fillColor: '#10b981',
          fillOpacity: 0.1,
          dashArray: '5 4',
        },
        onEachFeature: (_feature, layer) => {
          layer.bindTooltip(`Ward ${ward.ward_number}: ${ward.name}`, {
            sticky: true,
            className: 'field-ward-tooltip',
          });
        },
      }).addTo(wardsGroup);
    });

    tasks.forEach((task) => {
      if (task.latitude == null || task.longitude == null) return;
      const palette = getMarkerPalette(task);
      const marker = L.marker([task.latitude, task.longitude], {
        icon: createTaskIcon(task),
      });

      const popupEl = document.createElement('div');
      popupEl.style.minWidth = '220px';
      const actionBtn = onSelectRef.current
        ? `<a href="/tasks/${encodeURIComponent(task.id)}" data-open-task="${escapeHtml(task.id)}"
             style="display:inline-flex;align-items:center;justify-content:center;width:100%;background:#059669;color:#ffffff;font-weight:700;font-size:12px;padding:7px 10px;border-radius:8px;text-decoration:none;">
             Open Work Order →
           </a>`
        : `<a href="https://www.google.com/maps/search/?api=1&query=${task.latitude},${task.longitude}" target="_blank" rel="noreferrer"
             style="display:inline-flex;align-items:center;justify-content:center;width:100%;background:#059669;color:#ffffff;font-weight:700;font-size:12px;padding:7px 10px;border-radius:8px;text-decoration:none;">
             Navigate in Google Maps ↗
           </a>`;

      popupEl.innerHTML = `
        <div style="font-family:'Plus Jakarta Sans',Inter,sans-serif;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;">
            <span style="font-family:monospace;font-weight:800;font-size:12px;color:#065f46;">${escapeHtml(task.ticket_no)}</span>
            <span style="background:${palette.fill};color:#fff;font-weight:800;font-size:10px;padding:2px 8px;border-radius:9999px;">
              ${palette.label}
            </span>
          </div>
          <div style="font-weight:700;font-size:13px;color:#0f172a;line-height:1.35;margin-bottom:4px;">
            ${escapeHtml(task.title)}
          </div>
          <div style="font-size:11px;color:#475569;margin-bottom:8px;">
            Status: <strong>${escapeHtml(task.status)}</strong><br/>
            ${escapeHtml(task.landmark || (task.ward_name ? `Ward ${task.ward_number} (${task.ward_name})` : 'Field Location'))}
          </div>
          ${actionBtn}
        </div>
      `;

      const linkEl = popupEl.querySelector('a[data-open-task]');
      linkEl?.addEventListener('click', (evt) => {
        evt.preventDefault();
        onSelectRef.current?.(task.id);
      });

      marker.bindPopup(popupEl);
      marker.addTo(markersGroup);
    });

    if (markersGroup.getLayers().length === 1) {
      const only = tasks.find((t) => t.latitude != null && t.longitude != null);
      if (only && only.latitude != null && only.longitude != null) {
        map.setView([only.latitude, only.longitude], 16);
      }
    } else if (markersGroup.getLayers().length > 1) {
      const mBounds = markersGroup.getBounds();
      if (mBounds.isValid()) map.fitBounds(mBounds.pad(0.22), { maxZoom: 15 });
    } else if (wardsGroup.getLayers().length > 0) {
      const wBounds = wardsGroup.getBounds();
      if (wBounds.isValid()) map.fitBounds(wBounds.pad(0.15), { maxZoom: 13 });
    }
  }, [tasks, wards]);

  const geocodedCount = tasks.filter((t) => t.latitude != null && t.longitude != null).length;

  return (
    <div className="space-y-2.5">
      {showLegend && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs shadow-sm">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
              <span className="h-3 w-3 rounded-full bg-red-600 ring-2 ring-red-200" />
              URGENT
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
              <span className="h-3 w-3 rounded-full bg-amber-600 ring-2 ring-amber-200" />
              MEDIUM
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
              <span className="h-3 w-3 rounded-full bg-emerald-600 ring-2 ring-emerald-200" />
              LOW
            </span>
          </div>
          <span className="font-semibold text-slate-500">
            {geocodedCount} of {tasks.length} work order{tasks.length === 1 ? '' : 's'} pinned
          </span>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
        <div ref={containerRef} className={`w-full ${heightClass}`} />
      </div>
    </div>
  );
}
