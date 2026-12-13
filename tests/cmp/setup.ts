// jsdom has no modal <dialog>: open() and close() as the platform does, which is all BaseDialog needs.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
	this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
	if (!this.hasAttribute('open')) return;
	this.removeAttribute('open');
	this.dispatchEvent(new Event('close'));
};
// BaseTextarea sizes itself with a ResizeObserver.
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
};
// Tooltips and menus use the Popover API; jsdom lacks it and nothing here depends on it.
for (const name of ['showPopover', 'hidePopover', 'togglePopover'] as const) HTMLElement.prototype[name] ??= function () {};
