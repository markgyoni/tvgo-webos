import icon from '../../assets/icon.svg?raw';

// The same drawing as the TV's icon, in the app's own colour.
const drawing = icon.match(/<g id="logo">([\s\S]*)<\/g>/)![1]!.replace(/url\(#\w+\)|#[0-9a-f]{6}/g, 'currentColor');

export const Logo = () => <svg class="logo" viewBox="14 14 102 102" aria-hidden="true" innerHTML={drawing} />;
