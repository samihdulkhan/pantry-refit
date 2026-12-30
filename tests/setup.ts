import "dotenv/config";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.BETTER_AUTH_SECRET = "test-only-secret-that-is-at-least-32-characters";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
// Tests never use a real key or reach a real service. Nothing listens at this address.
process.env.ANTHROPIC_API_KEY = "test-key";
process.env.ANTHROPIC_BASE_URL = "http://127.0.0.1:9";
process.env.GEMINI_API_KEY = "test-gemini-key";
process.env.YOUTUBE_API_KEY = "test-youtube-key";
process.env.APIFY_API_TOKEN = "test-apify-key";
process.env.USDA_API_KEY = "test-usda-key";
process.env.GEMINI_API_URL = process.env.USDA_API_URL = process.env.YOUTUBE_API_URL = process.env.APIFY_API_URL = "http://127.0.0.1:9";
