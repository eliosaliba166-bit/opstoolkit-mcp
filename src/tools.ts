// Tool catalog. Each tool maps to one published OpsToolkit Apify Actor.
// Input schemas mirror the key fields of each Actor's .actor/input_schema.json.
// Prices come from the Actors' Apify Store pricing (pay per event).

export interface ToolDef {
  /** MCP tool name (snake_case). */
  name: string;
  /** Apify Actor name under the opstoolkit account. */
  actor: string;
  title: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
  /** Cost guard: defaults injected into the Actor input when the caller omits them. */
  defaults?: Record<string, unknown>;
}

const urlList = (description: string) => ({
  type: "array",
  items: { type: "string" },
  description,
});

export const TOOLS: ToolDef[] = [
  {
    name: "local_business_leads",
    actor: "local-business-leads",
    title: "Local business leads",
    description:
      "Find businesses by type and place (for example dentists in Austin, TX): name, address, phone, website, socials and coordinates, or a market-size count. Uses Overture Maps open data, not Google Maps. " +
      "Price: $0.40 per 1,000 businesses ($0.0004 per lead); count mode is $0.01 per business type. Billed to your Apify account.",
    inputSchema: {
      type: "object",
      properties: {
        categories: urlList(
          "Business types in plain words, one per entry, e.g. [\"dentist\", \"coffee shop\"]. A broad type includes its sub-types.",
        ),
        location: {
          type: "string",
          description:
            "City, region or country, with state or country if the name is common: 'Austin, TX', 'Beirut', 'Manchester, UK'.",
        },
        mode: {
          type: "string",
          enum: ["leads", "count"],
          description:
            "'leads' (default) returns one row per business. 'count' returns counts per business type, useful to size a market cheaply.",
        },
        maxResults: {
          type: "integer",
          minimum: 1,
          description: "Most businesses to return. This tool defaults to 25 to keep cost low. You pay per row returned.",
        },
        requireWebsite: { type: "boolean", description: "Only businesses that have a website (free filter)." },
        requirePhone: { type: "boolean", description: "Only businesses that have a phone number (free filter)." },
        requireEmail: {
          type: "boolean",
          description: "Only businesses with a role email. Overture rarely has emails, so this leaves few rows.",
        },
      },
      required: ["categories"],
    },
    defaults: { maxResults: 25 },
  },
  {
    name: "company_contact_finder",
    actor: "company-contact-finder",
    title: "Company contact finder",
    description:
      "Give company websites or domains, get one row per site: role emails (info@, sales@), phones, contact page, address and social profiles. Company level only, no personal emails, respects robots.txt. " +
      "Price: $2.50 per 1,000 websites ($0.0025 each); failed sites are free.",
    inputSchema: {
      type: "object",
      properties: {
        websites: urlList("Company websites, one per entry: a domain (acme.com) or a full URL."),
        maxPagesPerSite: {
          type: "integer",
          minimum: 1,
          maximum: 15,
          description: "Most pages to read per website (1 to 15, default 4): homepage plus best contact/imprint pages.",
        },
      },
      required: ["websites"],
    },
  },
  {
    name: "email_syntax_mx_validator",
    actor: "email-syntax-mx-validator",
    title: "Email syntax and MX validator",
    description:
      "Check email addresses and get a valid, risky, invalid or unknown verdict for each: syntax, MX records, disposable domains, role addresses (info@), typo fixes (gmial.com) and mail provider. DNS only, no SMTP probing. " +
      "Price: $0.40 per 1,000 addresses ($0.0004 each).",
    inputSchema: {
      type: "object",
      properties: {
        emails: urlList("Email addresses to check, e.g. [\"jane@acme.com\"]. 'Jane Doe <jane@acme.com>' is accepted."),
        emailFileUrls: urlList("Optional public links to .txt or .csv files that hold addresses."),
        csvColumn: {
          type: "string",
          description: "When a CSV has many columns, the header of the column that holds the address, e.g. email.",
        },
        flagRoleAccounts: {
          type: "boolean",
          description: "Mark role addresses (info@, support@, noreply@) as risky. Default true.",
        },
      },
    },
  },
  {
    name: "website_to_markdown_rag",
    actor: "website-to-markdown-rag",
    title: "Website to markdown for RAG",
    description:
      "Convert a website into clean markdown per page, with token counts and overlapping chunks ready for RAG and vector databases. Reads the sitemap, respects robots.txt. " +
      "Price: $1.50 per 1,000 pages ($0.0015 per page); pages under the minimum word count are skipped and not charged. Re-runs charge only new or changed pages when onlyNewOrChanged is true.",
    inputSchema: {
      type: "object",
      properties: {
        startUrls: urlList("Start pages of the websites to convert (up to 20), e.g. [\"https://docs.example.com\"]. Same-site pages only."),
        maxPages: {
          type: "integer",
          minimum: 1,
          description: "Total pages to convert. This tool defaults to 10 to keep cost low. You pay per page converted.",
        },
        discovery: {
          type: "string",
          enum: ["sitemap-then-crawl", "sitemap", "crawl"],
          description: "How pages are found. Default 'sitemap-then-crawl'.",
        },
        includeUrlPatterns: urlList("Keep only URLs matching these patterns (* is a wildcard)."),
        excludeUrlPatterns: urlList("Skip URLs matching these patterns. Skip wins over include."),
        outputMode: {
          type: "string",
          enum: ["pages", "chunks"],
          description: "'pages' (default): one row per page. 'chunks': one row per chunk for direct embedding.",
        },
        chunkSize: { type: "integer", description: "Target chunk size in estimated tokens (0 to 8000, default 512)." },
        chunkOverlap: { type: "integer", description: "Tokens repeated between chunks (default 64)." },
        onlyNewOrChanged: {
          type: "boolean",
          description: "Return (and charge) only pages that are new or changed since the last run.",
        },
        contentSelector: { type: "string", description: "CSS selector forcing which part of the page is the main content." },
      },
      required: ["startUrls"],
    },
    defaults: { maxPages: 10 },
  },
  {
    name: "ai_structured_extractor",
    actor: "ai-structured-extractor",
    title: "AI structured extractor",
    description:
      "Turn web pages or raw text into validated structured JSON without selectors. Give URLs plus the fields you want or a JSON Schema. One row per page, or a list of records from a listing page. Numbers come back as numbers, missing values as null. " +
      "Price: about $0.005 per page all in ($0.004 Actor fee plus roughly $0.0004 to $0.001 model usage billed to your Apify account). Unreadable pages are free.",
    inputSchema: {
      type: "object",
      properties: {
        urls: {
          type: "array",
          items: {
            type: "object",
            properties: { url: { type: "string" } },
            required: ["url"],
          },
          description: "Pages to read, as objects with a url key: [{\"url\": \"https://example.com/product/42\"}].",
        },
        texts: urlList("Optional text, markdown or HTML you already have, one string per page."),
        fields: urlList(
          "Fields you want back: a name, or 'name: type' with an optional hint after a dash, e.g. [\"title\", \"price: number\", \"in_stock: boolean\"].",
        ),
        schema: {
          type: "object",
          description: "A JSON Schema object, used instead of 'fields' for nested objects or enums.",
        },
        instructions: {
          type: "string",
          description: "Plain English guidance, e.g. 'Only the main product, prices in USD'.",
        },
        mode: {
          type: "string",
          enum: ["single", "list"],
          description: "'single': one record per page (default). 'list': a list of records from one listing page.",
        },
        model: {
          type: "string",
          enum: ["openai/gpt-4.1-nano", "google/gemini-3.1-flash-lite", "openai/gpt-5-mini"],
          description: "Model that reads the page. Default openai/gpt-4.1-nano (cheapest).",
        },
        maxPages: {
          type: "integer",
          minimum: 1,
          description: "Most URLs/texts to read. This tool defaults to 10 to keep cost low.",
        },
      },
    },
    defaults: { maxPages: 10 },
  },
  {
    name: "image_pdf_ocr",
    actor: "image-pdf-ocr",
    title: "Image and PDF OCR",
    description:
      "Extract text from image or scanned-PDF links: text per page as JSON with line confidence and boxes. English, Arabic, Russian, Hindi, French, Spanish, German. AI mode turns receipts and invoices into JSON via a schema. " +
      "Price: from $1.50 per 1,000 pages ($0.0015 per page, free engine); AI-engine pages are $0.003 each plus about $0.0004 model usage. Empty pages are free.",
    inputSchema: {
      type: "object",
      properties: {
        urls: urlList("Direct links to PNG, JPEG, WebP, TIFF, GIF, BMP or PDF files."),
        engine: {
          type: "string",
          enum: ["auto", "fast", "ai"],
          description: "'auto' (default): free engine first, AI only for low-confidence pages. 'fast': free engine only. 'ai': AI vision for every page.",
        },
        languages: urlList("Language codes: eng, ara, rus, hin, fra, spa, deu."),
        outputFormat: {
          type: "string",
          enum: ["text", "lines", "boxes"],
          description: "'text': page text only. 'lines' (default): text plus lines with confidence. 'boxes': adds bounding boxes.",
        },
        schema: {
          type: "object",
          description: "Optional JSON Schema for structured output (receipts, invoices); uses the AI engine.",
        },
        pdfMaxPages: {
          type: "integer",
          minimum: 1,
          maximum: 500,
          description: "Most pages to read per PDF. This tool defaults to 10 to keep cost low.",
        },
      },
      required: ["urls"],
    },
    defaults: { pdfMaxPages: 10 },
  },
  {
    name: "dataset_cleaner",
    actor: "dataset-cleaner",
    title: "Dataset cleaner",
    description:
      "Clean scraper, CSV or JSON rows: remove duplicates (exact, loose, fuzzy), normalize phones to E.164, emails, URLs, domains, dates and countries, split names, drop empty columns. No AI. Reads inline rows, Apify dataset IDs or file links. " +
      "Price: $0.0003 per row written ($0.30 per 1,000 rows); dropped rows are not charged.",
    inputSchema: {
      type: "object",
      properties: {
        rows: {
          type: "array",
          items: { type: "object" },
          description: "Rows to clean, as a JSON list of objects.",
        },
        datasetIds: urlList("IDs of Apify datasets your account can read."),
        fileUrls: urlList("Public links to CSV or JSON files (first CSV row is the header)."),
        rules: urlList("Cleaning rules, one per entry: 'column: operation option=value', e.g. 'phone: phone', 'email: email'."),
        defaultCountry: { type: "string", description: "Two-letter ISO country for phones without a + sign, e.g. US, LB, GB." },
        dedupeBy: urlList("Columns that identify one record, e.g. [\"phone\", \"email\"]."),
        dedupeMode: {
          type: "string",
          enum: ["exact", "loose", "fuzzy"],
          description: "How duplicates are matched. Default 'loose' (ignores case, accents, punctuation).",
        },
        dedupeMatch: { type: "string", enum: ["all", "any"], description: "'all' columns must match (default) or 'any' one." },
        keep: { type: "string", enum: ["first", "last", "most-complete"], description: "Which duplicate to keep. Default 'first'." },
        requiredFields: urlList("Columns that must be non-empty; rows missing them are dropped and not charged."),
        dropEmptyColumns: { type: "boolean", description: "Leave out columns with no values." },
        selectFields: urlList("Columns to keep, in output order."),
        maxRows: { type: "integer", minimum: 1, description: "Stop reading after this many rows." },
      },
    },
  },
  {
    name: "site_seo_link_audit",
    actor: "site-seo-link-audit",
    title: "Site SEO and broken link audit",
    description:
      "Audit a website page by page for SEO and broken links: titles, meta descriptions, H1, canonical, noindex, image alt text and dead links, discovered from the sitemap. " +
      "Price: $3 per 1,000 pages audited ($0.003 per page), link checks included.",
    inputSchema: {
      type: "object",
      properties: {
        startUrl: { type: "string", description: "Homepage of the site to audit, e.g. https://example.com." },
        maxPages: {
          type: "integer",
          minimum: 1,
          description: "Pages to audit (default 25 in the Actor). You pay per page audited.",
        },
        discovery: {
          type: "string",
          enum: ["sitemap-then-crawl", "sitemap", "crawl"],
          description: "How pages are found. Default 'sitemap-then-crawl'.",
        },
        sitemapUrl: { type: "string", description: "Sitemap address, only if not listed in robots.txt." },
        checkExternalLinks: { type: "boolean", description: "Also test links to other websites. Default true." },
        maxLinkChecks: { type: "integer", minimum: 0, description: "Most unique links to test in the run (default 500)." },
      },
      required: ["startUrl"],
    },
  },
  {
    name: "website_tech_stack_detector",
    actor: "website-tech-stack-detector",
    title: "Website tech stack detector",
    description:
      "Detect each site's tech stack: CMS, ecommerce platform, JS framework, analytics, ad pixels, chat, payments, CDN, hosting and email provider, with versions when shown. One row per site. " +
      "Price: $1 per 1,000 websites ($0.001 each); unreachable sites are free.",
    inputSchema: {
      type: "object",
      properties: {
        websites: urlList("Websites to check: a domain (acme.com) or full URL, one per entry."),
        includeDns: {
          type: "boolean",
          description: "Also read public DNS records to identify the email provider. Default true.",
        },
      },
      required: ["websites"],
    },
  },
  {
    name: "domain_rank_lookup",
    actor: "domain-rank-lookup",
    title: "Domain rank lookup",
    description:
      "Look up domains in the Majestic Million: global rank, TLD rank, referring subnets, weekly change and a 0 to 100 authority score. Open CC BY data, no scraping. Only the top 1M domains are ranked; others return rank null. " +
      "Price: $0.30 per 1,000 domains ($0.0003 each).",
    inputSchema: {
      type: "object",
      properties: {
        domains: urlList("Domains, host names or full URLs, e.g. [\"apify.com\", \"https://blog.example.co.uk/post\"]."),
        sortBy: {
          type: "string",
          enum: ["rank", "authority", "input"],
          description: "Order of output rows. Default 'rank'.",
        },
        minRank: { type: "integer", minimum: 1, maximum: 1000000, description: "Keep only domains ranked at this number or worse." },
        maxRank: { type: "integer", minimum: 1, maximum: 1000000, description: "Keep only domains ranked this number or better." },
        includeUnranked: {
          type: "boolean",
          description: "Return domains outside the top million with ranked=false (billed like others). Default true.",
        },
      },
      required: ["domains"],
    },
  },
  {
    name: "sec_edgar_company_data",
    actor: "sec-edgar-company-data",
    title: "SEC EDGAR company data",
    description:
      "US public company data from official SEC EDGAR: reported financials (revenue, net income, EPS, assets, cash flow) with the source filing, filing lists, or company profiles. Look up by ticker, CIK or name. Not investment advice. " +
      "Price: $0.003 per company ($3 per 1,000).",
    inputSchema: {
      type: "object",
      properties: {
        tickers: urlList("Stock tickers, e.g. [\"AAPL\", \"MSFT\", \"BRK-B\"]."),
        ciks: urlList("SEC Central Index Keys, digits only, e.g. [\"320193\"]."),
        names: urlList("Company names, matched against the SEC list of listed companies."),
        mode: {
          type: "string",
          enum: ["facts", "filings", "profile"],
          description: "'facts' (default): financial metrics. 'filings': list of filings. 'profile': company profile.",
        },
        metrics: urlList("Metrics for facts mode, e.g. revenue, netIncome. Empty returns all 12."),
        periods: {
          type: "string",
          enum: ["annual", "quarterly", "both"],
          description: "Fiscal period type for facts mode. Default 'annual'.",
        },
        years: { type: "integer", minimum: 1, maximum: 30, description: "Fiscal years back from the latest (default 5)." },
        forms: urlList("Form types to return in filings mode, e.g. [\"10-K\", \"10-Q\", \"8-K\"]."),
        since: { type: "string", description: "Filings filed on or after this date, YYYY-MM-DD." },
        maxFilings: { type: "integer", minimum: 1, maximum: 1000, description: "Most filings per company in filings mode (default 50)." },
      },
    },
  },
  {
    name: "product_price_monitor",
    actor: "product-price-monitor",
    title: "Product price monitor",
    description:
      "Read price, currency, stock, SKU and rating from product pages on independent online shops (schema.org data, respects robots.txt), plus change since the last run and price-drop / back-in-stock flags. " +
      "Price: $0.002 per product. Reuse the same historyStore name across runs to track changes.",
    inputSchema: {
      type: "object",
      properties: {
        urls: urlList("Links to single product pages, one per entry."),
        historyStore: {
          type: "string",
          description: "Name of the store that remembers each product's last price between runs. Default 'product-price-history'.",
        },
        dropThresholdPercent: {
          type: "number",
          minimum: 0,
          maximum: 100,
          description: "Percent change that sets the priceDrop / priceRise flags. Default 5.",
        },
        changedOnly: { type: "boolean", description: "Return only new or changed products (plus failures)." },
        useAI: {
          type: "boolean",
          description: "Use an AI model to read prices from pages without structured data (extra model cost).",
        },
        currencyHint: { type: "string", description: "3-letter currency code used when a page shows a price without a currency." },
        maxUrls: {
          type: "integer",
          minimum: 1,
          description: "Most product pages to check. This tool defaults to 50 to keep cost low.",
        },
      },
      required: ["urls"],
    },
    defaults: { maxUrls: 50 },
  },
];
