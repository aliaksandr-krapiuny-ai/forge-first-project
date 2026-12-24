import { BrowserBanner } from './browser/BrowserBanner.tsx';
import { DeviceGate } from './device/DeviceGate.tsx';
import { strings } from './strings.ts';

export function App() {
  return (
    <DeviceGate>
      {/* FF-10 moves the banner to the Login page and Mode Select. */}
      <BrowserBanner />
      <main className="shell">
        <h1>{strings.gameTitle}</h1>
      </main>
    </DeviceGate>
  );
}
