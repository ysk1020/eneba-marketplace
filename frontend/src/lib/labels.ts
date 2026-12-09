import type { Platform, Region } from '../types/api'

export const PLATFORM_LABELS: Record<Platform, string> = {
  steam: 'Steam',
  xbox: 'Xbox',
  psn: 'PlayStation',
  epic: 'Epic Games',
}

export const REGION_LABELS: Record<Region, string> = {
  global: 'Global',
  eu: 'Europe',
  us: 'United States',
}

export const PLATFORMS = Object.keys(PLATFORM_LABELS) as Platform[]
export const REGIONS = Object.keys(REGION_LABELS) as Region[]
