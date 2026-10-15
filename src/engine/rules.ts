import type { TechCategory } from "./types";

/**
 * Technology taxonomy. Detection is driven by dependency names, config files,
 * and workflow steps (strong evidence). README text and repo topics only add
 * weak evidence, which is shown but never scored.
 */

export type Capability = "auth" | "database" | "realtime" | "payments" | "ai" | "api" | "queue" | "testing" | "cloud";

export interface TechRule {
  name: string;
  category: TechCategory;
  capability?: Capability;
  /** npm package names; a trailing "/*" matches a scope prefix. */
  npm?: string[];
  /** PyPI package names (normalized to lowercase, "_" → "-"). */
  python?: string[];
  /** Root-level file or directory names (case-insensitive); "*.ext" matches by extension. */
  files?: string[];
  /** Patterns matched against GitHub Actions workflow files. */
  workflow?: RegExp[];
  /** Case-sensitive phrases used for weak README/topic matches and for grounding LLM output. */
  aliases: string[];
}

export const TECH_RULES: TechRule[] = [
  // Frontend
  { name: "React", category: "frontend", npm: ["react"], aliases: ["React", "React.js", "ReactJS"] },
  { name: "Next.js", category: "frontend", npm: ["next"], files: ["next.config.js", "next.config.mjs", "next.config.ts"], aliases: ["Next.js", "NextJS", "Nextjs"] },
  { name: "Vue", category: "frontend", npm: ["vue"], aliases: ["Vue", "Vue.js", "VueJS"] },
  { name: "Nuxt", category: "frontend", npm: ["nuxt"], aliases: ["Nuxt", "Nuxt.js"] },
  { name: "Angular", category: "frontend", npm: ["@angular/core"], files: ["angular.json"], aliases: ["Angular"] },
  { name: "Svelte", category: "frontend", npm: ["svelte", "@sveltejs/kit"], aliases: ["Svelte", "SvelteKit"] },
  { name: "Tailwind CSS", category: "frontend", npm: ["tailwindcss"], files: ["tailwind.config.js", "tailwind.config.ts"], aliases: ["Tailwind", "Tailwind CSS", "TailwindCSS"] },
  { name: "React Native", category: "frontend", npm: ["react-native", "expo"], aliases: ["React Native", "Expo"] },
  { name: "Streamlit", category: "frontend", python: ["streamlit"], aliases: ["Streamlit"] },

  // Backend
  { name: "Express.js", category: "backend", capability: "api", npm: ["express"], aliases: ["Express.js", "ExpressJS", "Express"] },
  { name: "NestJS", category: "backend", capability: "api", npm: ["@nestjs/core"], aliases: ["NestJS", "Nest.js"] },
  { name: "Fastify", category: "backend", capability: "api", npm: ["fastify"], aliases: ["Fastify"] },
  { name: "Hono", category: "backend", capability: "api", npm: ["hono"], aliases: ["Hono"] },
  { name: "GraphQL", category: "backend", capability: "api", npm: ["graphql", "@apollo/server", "@apollo/client"], python: ["graphene", "strawberry-graphql"], aliases: ["GraphQL"] },
  { name: "Django", category: "backend", capability: "api", python: ["django"], files: ["manage.py"], aliases: ["Django"] },
  { name: "Flask", category: "backend", capability: "api", python: ["flask"], aliases: ["Flask"] },
  { name: "FastAPI", category: "backend", capability: "api", python: ["fastapi"], aliases: ["FastAPI"] },
  // No strong source yet: pom.xml/build.gradle aren't fetched, and their presence alone doesn't imply Spring.
  { name: "Spring Boot", category: "backend", capability: "api", aliases: ["Spring Boot"] },
  { name: "Socket.IO", category: "backend", capability: "realtime", npm: ["socket.io", "socket.io-client", "ws"], python: ["python-socketio", "websockets"], aliases: ["Socket.IO", "WebSocket", "WebSockets"] },
  { name: "Auth.js", category: "backend", capability: "auth", npm: ["next-auth", "@auth/core", "passport", "jsonwebtoken", "jose", "@clerk/nextjs", "@clerk/clerk-react", "better-auth", "bcrypt", "bcryptjs"], python: ["django-allauth", "pyjwt", "python-jose", "authlib"], aliases: ["NextAuth", "Auth.js", "Passport", "JWT", "Clerk", "OAuth"] },
  { name: "Stripe", category: "backend", capability: "payments", npm: ["stripe", "@stripe/stripe-js"], python: ["stripe"], aliases: ["Stripe"] },
  { name: "Celery / BullMQ", category: "backend", capability: "queue", npm: ["bullmq", "bull", "amqplib", "kafkajs"], python: ["celery", "rq", "kafka-python"], aliases: ["Celery", "BullMQ", "RabbitMQ", "Kafka"] },

  // Databases
  { name: "PostgreSQL", category: "database", capability: "database", npm: ["pg", "postgres", "@neondatabase/serverless"], python: ["psycopg2", "psycopg2-binary", "psycopg", "asyncpg"], aliases: ["PostgreSQL", "Postgres"] },
  { name: "MySQL", category: "database", capability: "database", npm: ["mysql", "mysql2"], python: ["mysqlclient", "pymysql"], aliases: ["MySQL"] },
  { name: "MongoDB", category: "database", capability: "database", npm: ["mongodb", "mongoose"], python: ["pymongo", "motor", "mongoengine"], aliases: ["MongoDB", "Mongoose"] },
  { name: "Redis", category: "database", capability: "database", npm: ["redis", "ioredis", "@upstash/redis"], python: ["redis"], aliases: ["Redis"] },
  { name: "Prisma", category: "database", capability: "database", npm: ["prisma", "@prisma/client"], aliases: ["Prisma"] },
  { name: "Drizzle", category: "database", capability: "database", npm: ["drizzle-orm"], aliases: ["Drizzle"] },
  { name: "SQLAlchemy", category: "database", capability: "database", python: ["sqlalchemy", "sqlmodel"], aliases: ["SQLAlchemy"] },
  { name: "Supabase", category: "database", capability: "database", npm: ["@supabase/supabase-js"], python: ["supabase"], aliases: ["Supabase"] },
  { name: "Firebase", category: "database", capability: "database", npm: ["firebase", "firebase-admin"], python: ["firebase-admin"], aliases: ["Firebase", "Firestore"] },
  { name: "SQLite", category: "database", capability: "database", npm: ["better-sqlite3", "sqlite3"], aliases: ["SQLite"] },

  // DevOps
  { name: "Docker", category: "devops", files: ["Dockerfile", "docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml"], workflow: [/docker\/build-push-action/i], aliases: ["Docker", "Docker Compose"] },
  { name: "Kubernetes", category: "devops", capability: "cloud", files: ["k8s", "helm", "charts", "skaffold.yaml"], aliases: ["Kubernetes", "K8s", "Helm"] },
  { name: "Terraform", category: "devops", capability: "cloud", files: ["*.tf", "terraform"], aliases: ["Terraform"] },
  { name: "GitHub Actions", category: "devops", aliases: ["GitHub Actions"] },
  { name: "AWS", category: "devops", capability: "cloud", npm: ["aws-sdk", "@aws-sdk/*", "aws-cdk-lib"], python: ["boto3"], files: ["serverless.yml", "template.yaml", "cdk.json"], workflow: [/aws-actions\//i], aliases: ["AWS", "Amazon Web Services", "Lambda", "S3"] },
  { name: "Google Cloud", category: "devops", capability: "cloud", npm: ["@google-cloud/*"], python: ["google-cloud-storage", "google-cloud-bigquery"], workflow: [/google-github-actions\//i], aliases: ["Google Cloud", "GCP"] },
  { name: "Vercel", category: "devops", files: ["vercel.json"], aliases: ["Vercel"] },
  { name: "Netlify", category: "devops", files: ["netlify.toml"], aliases: ["Netlify"] },

  // AI / ML
  { name: "OpenAI", category: "ai", capability: "ai", npm: ["openai"], python: ["openai"], aliases: ["OpenAI", "GPT-4", "ChatGPT"] },
  { name: "Gemini", category: "ai", capability: "ai", npm: ["@google/generative-ai", "@google/genai"], python: ["google-generativeai", "google-genai"], aliases: ["Gemini"] },
  { name: "Anthropic", category: "ai", capability: "ai", npm: ["@anthropic-ai/sdk"], python: ["anthropic"], aliases: ["Anthropic", "Claude"] },
  { name: "LangChain", category: "ai", capability: "ai", npm: ["langchain", "@langchain/*"], python: ["langchain", "langchain-core", "langchain-community", "langgraph"], aliases: ["LangChain", "LangGraph"] },
  { name: "Vercel AI SDK", category: "ai", capability: "ai", npm: ["ai", "@ai-sdk/*"], aliases: ["Vercel AI SDK"] },
  { name: "Hugging Face", category: "ai", capability: "ai", npm: ["@huggingface/inference", "@huggingface/transformers"], python: ["transformers", "huggingface-hub", "datasets", "sentence-transformers"], aliases: ["Hugging Face", "HuggingFace", "Transformers"] },
  { name: "PyTorch", category: "ai", capability: "ai", python: ["torch", "pytorch-lightning", "lightning"], aliases: ["PyTorch"] },
  { name: "TensorFlow", category: "ai", capability: "ai", npm: ["@tensorflow/tfjs"], python: ["tensorflow", "keras"], aliases: ["TensorFlow", "Keras"] },
  { name: "scikit-learn", category: "ai", capability: "ai", python: ["scikit-learn", "sklearn", "xgboost", "lightgbm"], aliases: ["scikit-learn", "sklearn", "XGBoost"] },
  { name: "pandas / NumPy", category: "ai", python: ["pandas", "numpy", "polars"], aliases: ["pandas", "NumPy", "Polars"] },

  // Testing
  { name: "Jest", category: "testing", capability: "testing", npm: ["jest"], files: ["jest.config.js", "jest.config.ts"], aliases: ["Jest"] },
  { name: "Vitest", category: "testing", capability: "testing", npm: ["vitest"], files: ["vitest.config.ts", "vitest.config.js"], aliases: ["Vitest"] },
  { name: "Mocha", category: "testing", capability: "testing", npm: ["mocha"], aliases: ["Mocha"] },
  { name: "Testing Library", category: "testing", capability: "testing", npm: ["@testing-library/*"], aliases: ["Testing Library"] },
  { name: "Cypress", category: "testing", capability: "testing", npm: ["cypress"], files: ["cypress", "cypress.config.ts", "cypress.config.js"], aliases: ["Cypress"] },
  { name: "Playwright", category: "testing", capability: "testing", npm: ["@playwright/test", "playwright"], python: ["playwright", "pytest-playwright"], files: ["playwright.config.ts", "playwright.config.js"], aliases: ["Playwright"] },
  { name: "pytest", category: "testing", capability: "testing", python: ["pytest"], files: ["pytest.ini", "conftest.py"], aliases: ["pytest", "PyTest"] },
];

/** Languages that don't indicate programming skill on their own. */
export const MARKUP_LANGUAGES = new Set([
  "HTML", "CSS", "SCSS", "Sass", "Less", "Makefile", "Dockerfile", "Procfile", "Batchfile",
  "Jupyter Notebook", "TeX", "Roff", "Markdown", "MDX", "Handlebars", "EJS", "Pug",
]);

/**
 * Technologies that may appear in LLM output but have no detection rule.
 * Used only for grounding checks: if the model mentions one that wasn't
 * detected, the claim is treated as unsupported.
 */
export const EXTRA_GROUNDING_TERMS = [
  "Java", "Kotlin", "Swift", "Rust", "Golang", "C#", "C++", ".NET", "Ruby on Rails", "Rails", "Laravel", "PHP",
  "Scala", "Elixir", "Haskell", "Flutter", "Dart", "Svelte", "Remix", "Astro", "jQuery", "Bootstrap", "Redux",
  "Azure", "Kafka", "Spark", "Hadoop", "Airflow", "Snowflake", "Elasticsearch", "DynamoDB", "Cassandra",
  "Unity", "Unreal", "Solidity", "Ethereum", "Web3", "Jenkins", "CircleCI", "Ansible", "Prometheus", "Grafana",
  "MLflow", "Kubeflow", "OpenCV", "spaCy", "NLTK", "LlamaIndex", "Pinecone", "Chroma", "Weaviate",
];

/** A category counts as fully covered once this many of its technologies are detected. */
export const COVERAGE_SATURATION = 4;
