import { ReactElement } from 'react';
import { createRoot, Root } from 'react-dom/client';

export interface ShadowMount {
    host: HTMLElement;
    root: Root;
    unmount: () => void;
}

/**
 * Mounts a React tree into a shadow root attached to `host`, so Carleton's page CSS cannot leak in
 * and our CSS cannot leak out. `css` is injected as a <style> element inside the shadow root.
 */
export const mountShadow = (host: HTMLElement, element: ReactElement, css: string): ShadowMount => {
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '';
    const style = document.createElement('style');
    style.textContent = css;
    const container = document.createElement('div');
    shadow.append(style, container);
    const root = createRoot(container);
    root.render(element);
    return {
        host,
        root,
        unmount: () => {
            root.unmount();
            shadow.innerHTML = '';
        },
    };
};
