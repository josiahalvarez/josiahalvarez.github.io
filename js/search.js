const form = document.querySelector("#site-search");
const input = document.querySelector("#search-query");
const status = document.querySelector("#search-status");
const results = document.querySelector("#search-results");
let documentsPromise;

function normalize(value) {
	return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
}

async function fetchDocuments() {
	const indexResponse = await fetch("search-index.json");
	if (!indexResponse.ok) {
		throw new Error(`Could not load search-index.json (${indexResponse.status})`);
	}

	const entries = await indexResponse.json();
	if (!Array.isArray(entries)) {
		throw new Error("search-index.json must contain an array of pages");
	}

	return Promise.all(entries.map(async (entry) => {
		const response = await fetch(entry.url);
		if (!response.ok) {
			throw new Error(`Could not load ${entry.url} (${response.status})`);
		}

		const html = await response.text();
		const page = new DOMParser().parseFromString(html, "text/html");
		const content = page.querySelector(".content") || page.body;
		const searchableContent = content.cloneNode(true);
		searchableContent.querySelectorAll("nav, header, footer, script, style, noscript").forEach((element) => {
			element.remove();
		});

		return {
			url: entry.url,
			title: entry.title,
			text: searchableContent.textContent.replace(/\s+/g, " ").trim()
		};
	}));
}

function getDocuments() {
	if (!documentsPromise) {
		documentsPromise = fetchDocuments().catch((error) => {
			documentsPromise = undefined;
			throw error;
		});
	}

	return documentsPromise;
}

function addResult(page, queryTerms) {
	const item = document.createElement("li");
	const link = document.createElement("a");
	link.href = page.url;
	link.textContent = page.title;
	item.append(link);

	const normalizedText = normalize(page.text);
	const matchPosition = queryTerms
		.map((term) => normalizedText.indexOf(term))
		.filter((position) => position >= 0)
		.sort((left, right) => left - right)[0];
	const start = matchPosition === undefined ? 0 : Math.max(0, matchPosition - 70);
	const snippet = document.createElement("p");
	snippet.textContent = `${start > 0 ? "…" : ""}${page.text.slice(start, start + 180)}${start + 180 < page.text.length ? "…" : ""}`;
	item.append(snippet);
	results.append(item);
}

async function search(query) {
	results.replaceChildren();
	if (!query) {
		status.textContent = "Enter a search term.";
		return;
	}

	status.textContent = "Searching…";
	try {
		const pages = await getDocuments();
		const queryTerms = normalize(query).split(/\s+/).filter(Boolean);
		const matches = pages
			.map((page) => {
				const title = normalize(page.title);
				const text = normalize(page.text);
				const matchesAllTerms = queryTerms.every((term) => title.includes(term) || text.includes(term));
				const titleScore = queryTerms.filter((term) => title.includes(term)).length;
				return { page, matchesAllTerms, titleScore };
			})
			.filter((result) => result.matchesAllTerms)
			.sort((left, right) => right.titleScore - left.titleScore);

		matches.forEach(({ page }) => addResult(page, queryTerms));
		status.textContent = matches.length
			? `${matches.length} result${matches.length === 1 ? "" : "s"}`
			: "No results found.";
	} catch (error) {
		console.error(error);
		status.textContent = "Search could not load the site pages. Please try again.";
	}
}

form.addEventListener("submit", (event) => {
	event.preventDefault();
	const query = input.value.trim();
	const url = new URL(window.location.href);
	if (query) {
		url.searchParams.set("q", query);
	} else {
		url.searchParams.delete("q");
	}
	window.history.replaceState(null, "", url);
	search(query);
});

const initialQuery = new URLSearchParams(window.location.search).get("q");
if (initialQuery) {
	input.value = initialQuery;
	search(initialQuery);
}
