"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";

export type MapShopMarker = {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
  building?: string | null;
  floor?: string | null;
  stallNo?: string | null;
  phone?: string | null;
  stopNumber?: number;
  subtitle?: string;
};

export type SpRoadMapProps = {
  shops: MapShopMarker[];
  routeStopIds?: string[];
  selectedShopId?: string | null;
  onSelectShop?: (shopId: string) => void;
  pickerPin?: { lat: number; lng: number } | null;
  onPickLocation?: (coords: { lat: number; lng: number }) => void;
  height?: number;
  interactiveZoom?: boolean;
  focusTrigger?: number;
  ariaLabel?: string;
};

const BENGALURU_CENTER: [number, number] = [12.9716, 77.5946];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function googleMapsUrl(lat: number, lng: number, label?: string): string {
  const query = label ? `${lat.toFixed(6)},${lng.toFixed(6)} (${label})` : `${lat.toFixed(6)},${lng.toFixed(6)}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function SpRoadMap({
  shops,
  routeStopIds,
  selectedShopId,
  onSelectShop,
  pickerPin,
  onPickLocation,
  height = 320,
  interactiveZoom = false,
  focusTrigger = 0,
  ariaLabel = "Bengaluru electronics shop map",
}: SpRoadMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const baseLayerGroupRef = useRef<import("leaflet").LayerGroup | null>(null);
  const layerGroupRef = useRef<import("leaflet").LayerGroup | null>(null);
  const markerMapRef = useRef<Map<string, import("leaflet").Marker>>(new Map());
  const [mapReady, setMapReady] = useState(false);
  const [mapStyle, setMapStyle] = useState<"streets" | "satellite">("streets");

  const selectedShopIdRef = useRef(selectedShopId);
  const onSelectShopRef = useRef(onSelectShop);
  const onPickLocationRef = useRef(onPickLocation);
  const lastBoundsSigRef = useRef<string>("");

  useEffect(() => {
    selectedShopIdRef.current = selectedShopId;
  }, [selectedShopId]);

  useEffect(() => {
    onSelectShopRef.current = onSelectShop;
  }, [onSelectShop]);

  useEffect(() => {
    onPickLocationRef.current = onPickLocation;
  }, [onPickLocation]);

  // Effect 1: Initialize Leaflet map once per mount so animations/panes never collide on prop changes
  useEffect(() => {
    let cancelled = false;

    async function mountMap() {
      const container = containerRef.current;
      if (!container) return;

      const L = await import("leaflet");
      if (cancelled || !containerRef.current) return;

      // Clear any leftover StrictMode Leaflet instance safely before creating a fresh one
      const rawEl = container as HTMLDivElement & { _leaflet_id?: number };
      if (rawEl._leaflet_id) {
        delete rawEl._leaflet_id;
      }
      container.replaceChildren();

      const map = L.map(container, {
        center: BENGALURU_CENTER,
        zoom: 12,
        scrollWheelZoom: false,
        keyboard: true,
        zoomAnimation: false,
        fadeAnimation: false,
        markerZoomAnimation: false,
      });

      const baseLayerGroup = L.layerGroup().addTo(map);
      const layerGroup = L.layerGroup().addTo(map);

      leafletRef.current = L;
      mapRef.current = map;
      baseLayerGroupRef.current = baseLayerGroup;
      layerGroupRef.current = layerGroup;
      setMapReady(true);
    }

    void mountMap();

    return () => {
      cancelled = true;
      setMapReady(false);
      const map = mapRef.current;
      mapRef.current = null;
      baseLayerGroupRef.current = null;
      layerGroupRef.current = null;
      if (map) {
        try {
          map.stop();
          map.off();
          map.remove();
        } catch {
          // Ignore teardown errors if DOM node was already detached.
        }
      }
      if (containerRef.current) {
        const rawEl = containerRef.current as HTMLDivElement & { _leaflet_id?: number };
        delete rawEl._leaflet_id;
        containerRef.current.replaceChildren();
      }
    };
  }, []);

  // Effect 1b: Swap reliably between crisp OpenStreetMap raster Streets and clean Satellite imagery + place names
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const baseGroup = baseLayerGroupRef.current;
    if (!mapReady || !L || !map || !baseGroup || !containerRef.current?.isConnected) return;

    baseGroup.clearLayers();

    if (mapStyle === "satellite") {
      L.tileLayer(
        "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
          attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics",
          maxZoom: 19,
          keepBuffer: 6,
          updateWhenZooming: false,
          updateWhenIdle: true,
        }
      ).addTo(baseGroup);

      L.tileLayer(
        "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
        {
          maxZoom: 19,
          keepBuffer: 6,
          updateWhenZooming: false,
          updateWhenIdle: true,
        }
      ).addTo(baseGroup);
      return;
    }

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
      keepBuffer: 6,
      updateWhenZooming: false,
      updateWhenIdle: true,
    }).addTo(baseGroup);
  }, [mapReady, mapStyle]);

  // Effect 2: Sync markers, route polyline, and map click handlers cleanly without recreating map panes
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    const container = containerRef.current;
    if (!mapReady || !L || !map || !layerGroup || !container || !container.isConnected) {
      return;
    }

    layerGroup.clearLayers();
    markerMapRef.current.clear();
    map.off("click");

    const validShops = shops.filter(
      (s): s is MapShopMarker & { lat: number; lng: number } =>
        typeof s.lat === "number" &&
        Number.isFinite(s.lat) &&
        typeof s.lng === "number" &&
        Number.isFinite(s.lng)
    );

    const boundsPoints: [number, number][] = [];

    if (pickerPin && onPickLocationRef.current) {
      const pinIcon = L.divIcon({
        className: "engi-map-pin-wrap",
        html: `<span class="engi-map-pin engi-map-pin--picker">PIN</span>`,
        iconSize: [34, 24],
        iconAnchor: [17, 12],
      });

      const marker = L.marker([pickerPin.lat, pickerPin.lng], {
        icon: pinIcon,
        draggable: true,
      }).addTo(layerGroup);

      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        onPickLocationRef.current?.({
          lat: Number(pos.lat.toFixed(6)),
          lng: Number(pos.lng.toFixed(6)),
        });
      });

      map.on("click", (e: import("leaflet").LeafletMouseEvent) => {
        marker.setLatLng(e.latlng);
        onPickLocationRef.current?.({
          lat: Number(e.latlng.lat.toFixed(6)),
          lng: Number(e.latlng.lng.toFixed(6)),
        });
      });

      boundsPoints.push([pickerPin.lat, pickerPin.lng]);
    } else {
      for (const shop of validShops) {
        const isSelected = selectedShopId === shop.id;
        const label = shop.stopNumber ? String(shop.stopNumber).padStart(2, "0") : "•";
        const pinPx = shop.stopNumber ? 28 : 24;
        const icon = L.divIcon({
          className: "engi-map-pin-wrap",
          html: `<span class="engi-map-pin ${shop.stopNumber ? "engi-map-pin--stop" : ""} ${isSelected ? "is-selected" : ""}">${escapeHtml(label)}</span>`,
          iconSize: [pinPx, pinPx],
          iconAnchor: [pinPx / 2, pinPx / 2],
        });

        const addr = [shop.building, shop.floor, shop.stallNo].filter(Boolean).join(" · ");
        const gmaps = googleMapsUrl(shop.lat, shop.lng, shop.name);
        const popupHtml = [
          `<div class="engi-map-popup">`,
          `<strong>${escapeHtml(shop.name)}</strong>`,
          addr ? `<div>${escapeHtml(addr)}</div>` : "",
          shop.subtitle ? `<div class="engi-map-popup-sub">${escapeHtml(shop.subtitle)}</div>` : "",
          `<div style="margin-top:4px"><a href="${escapeHtml(gmaps)}" target="_blank" rel="noopener noreferrer">Open in Google Maps &rarr;</a></div>`,
          `</div>`,
        ].join("");

        const marker = L.marker([shop.lat, shop.lng], { icon }).addTo(layerGroup);
        marker.bindPopup(popupHtml);
        marker.on("click", () => {
          onSelectShopRef.current?.(shop.id);
        });
        markerMapRef.current.set(shop.id, marker);
        boundsPoints.push([shop.lat, shop.lng]);
      }

      if (routeStopIds && routeStopIds.length > 1) {
        const shopById = new Map(validShops.map((s) => [s.id, s]));
        const routeCoords = routeStopIds
          .map((id) => shopById.get(id))
          .filter((s): s is MapShopMarker & { lat: number; lng: number } => Boolean(s))
          .map((s) => [s.lat, s.lng] as [number, number]);

        if (routeCoords.length > 1) {
          L.polyline(routeCoords, {
            color: "#15803d",
            weight: 3,
            dashArray: "6 6",
            opacity: 0.9,
          }).addTo(layerGroup);
        }
      }
    }

    const boundsSig = JSON.stringify({
      ids: validShops.map((s) => `${s.id}:${s.lat}:${s.lng}`),
      routeStopIds: routeStopIds ?? [],
      pickerPin: pickerPin ?? null,
    });
    if (lastBoundsSigRef.current !== boundsSig) {
      lastBoundsSigRef.current = boundsSig;
      if (boundsPoints.length > 1) {
        map.fitBounds(boundsPoints, { padding: [36, 36], maxZoom: 16, animate: false });
      } else if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 16, { animate: false });
      } else {
        map.setView(BENGALURU_CENTER, 12, { animate: false });
      }
    }

    if (selectedShopId) {
      const selectedMarker = markerMapRef.current.get(selectedShopId);
      if (selectedMarker) {
        selectedMarker.openPopup();
      }
    }
  }, [mapReady, shops, routeStopIds, selectedShopId, pickerPin]);

  // Effect 3: Update scroll-wheel zoom, Leaflet container size, and keyboard focus on expand/collapse
  useEffect(() => {
    const map = mapRef.current;
    const container = containerRef.current;
    if (!mapReady || !map || !container || !container.isConnected) return;

    if (interactiveZoom) {
      map.scrollWheelZoom.enable();
      map.keyboard.enable();
    } else {
      map.scrollWheelZoom.disable();
    }

    const rafId = window.requestAnimationFrame(() => {
      if (!mapRef.current || !containerRef.current?.isConnected) return;
      mapRef.current.invalidateSize({ animate: false });
      if (focusTrigger > 0 && interactiveZoom) {
        containerRef.current.focus({ preventScroll: true });
      }
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [mapReady, height, interactiveZoom, focusTrigger]);

  return (
    <div className="sp-map-frame" data-map-style={mapStyle} style={{ height }}>
      <div className="sp-map-style-switch" role="group" aria-label="Map layer mode">
        <button
          type="button"
          className={`sp-map-style-btn ${mapStyle === "streets" ? "is-active" : ""}`}
          aria-pressed={mapStyle === "streets"}
          onClick={() => setMapStyle("streets")}
        >
          Streets
        </button>
        <button
          type="button"
          className={`sp-map-style-btn ${mapStyle === "satellite" ? "is-active" : ""}`}
          aria-pressed={mapStyle === "satellite"}
          onClick={() => setMapStyle("satellite")}
        >
          Satellite
        </button>
      </div>
      <div
        ref={containerRef}
        className="sp-map-canvas"
        tabIndex={0}
        role="region"
        aria-label={ariaLabel}
      />
    </div>
  );
}
