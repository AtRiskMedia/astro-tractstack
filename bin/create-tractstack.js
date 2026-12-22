#!/usr/bin/env node

import {
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
  existsSync,
} from 'fs';
import { basename, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { homedir } from 'os';
import { execSync } from 'child_process';
import prompts from 'prompts';
import kleur from 'kleur';
import { checkGoBackend } from '../dist/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadInstallManifest() {
  const pkg = JSON.parse(
    readFileSync(resolve(__dirname, '../package.json'), 'utf-8')
  );
  const manifest = pkg.tractstackInstall;
  if (!manifest?.dependencies) {
    throw new Error(
      'astro-tractstack package.json is missing tractstackInstall.dependencies'
    );
  }
  return manifest;
}

// This package's own name and version: a project it creates installs the release the
// scaffolder itself came from.
function loadOwnPackage() {
  const pkg = JSON.parse(
    readFileSync(resolve(__dirname, '../package.json'), 'utf-8')
  );
  return { name: pkg.name, version: pkg.version };
}

// What may already be in a folder for it to count as empty: the settings the caller
// wrote, and what a package manager leaves when this package was added first.
const EMPTY_FOLDER_ALLOWS = new Set([
  '.env',
  '.npmrc',
  'package.json',
  'node_modules',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'package-lock.json',
  'yarn.lock',
]);

function hasAstroConfig() {
  return existsSync('./astro.config.mjs') || existsSync('./astro.config.ts');
}

// A folder with no Astro project in it and nothing else of its own: the scaffolder
// creates the project there, from the versions this package names.
function isEmptyFolder() {
  return readdirSync('.').every((entry) => EMPTY_FOLDER_ALLOWS.has(entry));
}

// The start of a project: what Astro's minimal template gives and the rest of this
// script does not write. Fields already in a package.json are kept.
function writeStartingPackageJson() {
  let pkg = {};
  if (existsSync('package.json')) {
    pkg = JSON.parse(readFileSync('package.json', 'utf-8'));
  }
  const name =
    basename(resolve('.'))
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^[._-]+/, '') || 'my-tractstack';
  const next = {
    name: pkg.name || name,
    type: 'module',
    version: pkg.version || '0.0.1',
    private: true,
    ...pkg,
  };
  next.type = 'module';
  writeFileSync('package.json', JSON.stringify(next, null, 2) + '\n');
}

// pnpm runs a dependency's build script only when the project allows it, and pnpm 12
// fails the install when one is neither allowed nor refused. esbuild has one. A new
// project says so in pnpm-workspace.yaml; a file that already decides it is left alone.
function allowEsbuildBuild() {
  const file = 'pnpm-workspace.yaml';
  const current = existsSync(file) ? readFileSync(file, 'utf-8') : '';
  if (/^allowBuilds:/m.test(current)) return;
  const separator = current === '' || current.endsWith('\n') ? '' : '\n';
  writeFileSync(file, `${current}${separator}allowBuilds:\n  esbuild: true\n`);
}

function projectDependsOn(name) {
  try {
    const pkg = JSON.parse(readFileSync('package.json', 'utf-8'));
    return Boolean(pkg.dependencies?.[name] || pkg.devDependencies?.[name]);
  } catch {
    return false;
  }
}

function formatPackageSpecs(deps) {
  return Object.entries(deps)
    .map(([name, version]) => (version ? `${name}@${version}` : name))
    .join(' ');
}

// Detect package manager
function detectPackageManager() {
  if (existsSync('pnpm-lock.yaml')) return 'pnpm';
  if (existsSync('yarn.lock')) return 'yarn';
  if (existsSync('package-lock.json')) return 'npm';

  try {
    const pkg = JSON.parse(readFileSync('package.json', 'utf-8'));
    if (pkg.packageManager?.startsWith('pnpm')) return 'pnpm';
    if (pkg.packageManager?.startsWith('yarn')) return 'yarn';
  } catch {}

  return 'pnpm';
}

// Parse existing .env file
function getEnvState() {
  const defaults = {
    goBackend: 'http://localhost:8080',
    tenantId: 'default',
    goBackendPath: `${homedir()}/t8k-go-server/`,
    enableMultiTenant: false,
  };

  const found = {
    goBackend: false,
    tenantId: false,
    goBackendPath: false,
    enableMultiTenant: false,
  };

  if (!existsSync('.env')) {
    return { envDefaults: defaults, envState: found };
  }

  try {
    const envContent = readFileSync('.env', 'utf-8');
    const envVars = {};

    envContent.split('\n').forEach((line) => {
      line = line.trim();
      if (line && !line.startsWith('#')) {
        const [key, ...valueParts] = line.split('=');
        if (key && valueParts.length > 0) {
          let value = valueParts.join('=').trim();
          if (
            (value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))
          ) {
            value = value.slice(1, -1);
          }
          envVars[key.trim()] = value;
        }
      }
    });

    return {
      envDefaults: {
        goBackend: envVars.PUBLIC_GO_BACKEND || defaults.goBackend,
        tenantId: envVars.PUBLIC_TENANTID || defaults.tenantId,
        goBackendPath:
          envVars.PRIVATE_GO_BACKEND_PATH || defaults.goBackendPath,
        enableMultiTenant:
          envVars.PUBLIC_ENABLE_MULTI_TENANT === 'true' ||
          defaults.enableMultiTenant,
      },
      envState: {
        goBackend: !!envVars.PUBLIC_GO_BACKEND,
        tenantId: !!envVars.PUBLIC_TENANTID,
        goBackendPath: !!envVars.PRIVATE_GO_BACKEND_PATH,
        enableMultiTenant: envVars.PUBLIC_ENABLE_MULTI_TENANT !== undefined,
      },
    };
  } catch (error) {
    console.log(
      kleur.yellow('⚠️ Found .env file but could not parse it, using defaults')
    );
    return { envDefaults: defaults, envState: found };
  }
}

async function main() {
  // ASCII art
  console.log(
    kleur.blue().bold(`
 ▄██▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄██▄▄▄▄▄▄▄██▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄ ▄▄▄
  ██  ██ ██ ▀▀ ██ ██ ▀▀ ██ ██ ▀▀ ██ ▀▀ ██ ██ ▀▀ ██ ██
  ██  ██▀█▄ ██▀██ ██ ▄▄ ██ ▀▀▀██ ██ ██▀██ ██ ▄▄ ██▀█▄
  ██  ██ ██ ██▄██ ██▄██ ██ ██▄██ ██ ██▄██ ██▄██ ██ ██
   ▀▀                   ▀▀       ▀▀             ▀▀ ▀▀▀
`)
  );

  console.log(kleur.white().bold('  build your own adaptive website'));
  console.log(kleur.reset('  made by At Risk Media\n'));

  // Parse command line arguments
  const args = process.argv.slice(2);
  let includeExamples = false;
  let enableMultiTenant = false;
  let showHelp = false;
  let assumeYes = false;
  let skipBuild = false;
  let packageSpec = '';

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--examples') {
      includeExamples = true;
    } else if (args[i] === '--multi-tenant') {
      enableMultiTenant = true;
    } else if (args[i] === '--yes' || args[i] === '-y') {
      assumeYes = true;
    } else if (args[i] === '--no-build') {
      skipBuild = true;
    } else if (args[i] === '--package') {
      if (!args[i + 1] || args[i + 1].startsWith('-')) {
        console.log(kleur.red('❌ --package needs a package spec'));
        process.exit(1);
      }
      packageSpec = args[i + 1];
      i++;
    } else if (args[i].startsWith('--package=')) {
      packageSpec = args[i].slice('--package='.length);
    } else if (args[i] === '--help' || args[i] === '-h') {
      showHelp = true;
    }
  }

  if (showHelp) {
    console.log(`${kleur.bold('create-tractstack')} - Initialize a new TractStack project

${kleur.bold('Usage:')}
  create-tractstack [options]

${kleur.bold('Options:')}
  --examples        Include example components and CodeHooks
  --multi-tenant    Enable multi-tenant functionality for sandbox hosting
  --yes, -y         Ask nothing: every setting comes from .env and these options
  --no-build        Do not run the first build (the caller runs it)
  --package <spec>  In a new project, install astro-tractstack from this
                    (default: the release this command came from)
  --help, -h        Show this help message

Run it in an Astro project, or in an empty folder to create one.

With --yes, .env must hold PUBLIC_GO_BACKEND, PRIVATE_GO_BACKEND_PATH and
PUBLIC_ENABLE_MULTI_TENANT (or pass --multi-tenant), and PUBLIC_TENANTID when
multi-tenant is on.

${kleur.bold('Examples:')}
  create-tractstack
  create-tractstack --examples
  create-tractstack --multi-tenant
  create-tractstack --examples --multi-tenant
  create-tractstack --yes --no-build`);
    process.exit(0);
  }

  // An Astro project, or an empty folder to create one in. Anything else is refused:
  // this command writes a project's files where it stands.
  const newProject = !hasAstroConfig();
  if (newProject && !isEmptyFolder()) {
    console.log(kleur.red("❌ This doesn't appear to be an Astro project."));
    console.log(
      'Run this command in the root of your Astro project, or in an empty folder to create one:\n'
    );
    console.log(kleur.cyan('mkdir my-tractstack-site'));
    console.log(kleur.cyan('cd my-tractstack-site'));
    console.log(kleur.cyan('npx create-tractstack'));
    process.exit(1);
  }
  if (newProject) {
    console.log(
      kleur.cyan('📦 No Astro project here: creating one in this folder\n')
    );
  }

  // Parse existing .env values
  const { envDefaults, envState } = getEnvState();
  const hasExistingEnv = existsSync('.env');

  if (hasExistingEnv) {
    console.log(
      kleur.yellow(
        '📁 Found existing .env file, using current values as defaults\n'
      )
    );
  }

  // --yes asks nothing. A setting it cannot find is an error that names it: a guess
  // here would point the site at the wrong backend.
  if (assumeYes) {
    const missing = [];
    if (!envState.goBackend) missing.push('PUBLIC_GO_BACKEND');
    if (!envState.goBackendPath) missing.push('PRIVATE_GO_BACKEND_PATH');
    if (!envState.enableMultiTenant && !enableMultiTenant)
      missing.push('PUBLIC_ENABLE_MULTI_TENANT');
    if (
      (enableMultiTenant || envDefaults.enableMultiTenant) &&
      !envState.tenantId
    )
      missing.push('PUBLIC_TENANTID');
    if (missing.length > 0) {
      console.log(
        kleur.red(`❌ --yes needs these in .env: ${missing.join(', ')}`)
      );
      process.exit(1);
    }
    const problem = checkGoBackend(envDefaults.goBackend);
    if (problem) {
      console.log(
        kleur.red(`❌ PUBLIC_GO_BACKEND in .env: the address ${problem}`)
      );
      process.exit(1);
    }
  }

  // Build prompts array conditionally - only prompt for values not in .env
  const promptQuestions = [];

  if (!envState.goBackend) {
    promptQuestions.push({
      type: 'text',
      name: 'goBackend',
      message: 'TractStack Go backend URL:',
      initial: envDefaults.goBackend,
      validate: (value) => {
        const problem = checkGoBackend(value);
        return problem ? `The address ${problem}` : true;
      },
    });
  } else {
    console.log(
      kleur.green(`✓ Using Go backend URL: ${envDefaults.goBackend}`)
    );
  }

  if (!envState.enableMultiTenant && !enableMultiTenant) {
    promptQuestions.push({
      type: 'confirm',
      name: 'enableMultiTenant',
      message: 'Enable multi-tenant functionality?',
      initial: enableMultiTenant || envDefaults.enableMultiTenant,
    });
  } else {
    const willEnable = enableMultiTenant || envDefaults.enableMultiTenant;
    console.log(
      kleur.green(
        `✓ Multi-tenant functionality: ${willEnable ? 'enabled' : 'disabled'}`
      )
    );
  }

  // Only prompt for tenantId if multi-tenant will be enabled and tenantId not in .env
  const willEnableMultiTenant =
    enableMultiTenant || envDefaults.enableMultiTenant;
  if (willEnableMultiTenant && !envState.tenantId) {
    promptQuestions.push({
      type: 'text',
      name: 'tenantId',
      message: 'Tenant ID:',
      initial: envDefaults.tenantId,
      validate: (value) => value.length > 0 || 'Tenant ID is required',
    });
  } else if (willEnableMultiTenant) {
    console.log(kleur.green(`✓ Using Tenant ID: ${envDefaults.tenantId}`));
  }

  if (!envState.goBackendPath) {
    promptQuestions.push({
      type: 'text',
      name: 'goBackendPath',
      message: 'TractStack Go backend path:',
      initial: envDefaults.goBackendPath,
      validate: (value) => {
        if (!value || value.trim().length === 0) {
          return 'Backend path is required';
        }
        return true;
      },
    });
  } else {
    console.log(
      kleur.green(`✓ Using Go backend path: ${envDefaults.goBackendPath}`)
    );
  }

  // Always ask about examples (not stored in .env)
  promptQuestions.push({
    type: 'confirm',
    name: 'includeExamples',
    message: 'Include CodeHook examples? (custom components)',
    initial: includeExamples,
  });

  // Run prompts only if there are questions, and never with --yes
  const responses =
    promptQuestions.length > 0 && !assumeYes
      ? await prompts(promptQuestions)
      : {};

  // Merge responses with env defaults for final values
  const finalResponses = {
    goBackend: responses.goBackend || envDefaults.goBackend,
    enableMultiTenant:
      responses.enableMultiTenant === true || // explicit true from prompt
      enableMultiTenant || // CLI flag --multi-tenant
      envDefaults.enableMultiTenant === true, // existing .env value was "true"
    tenantId: responses.tenantId || envDefaults.tenantId,
    goBackendPath: responses.goBackendPath || envDefaults.goBackendPath,
    includeExamples: responses.includeExamples ?? includeExamples,
  };

  if (!finalResponses.goBackend) {
    console.log(kleur.red('\n✗ Setup cancelled.'));
    process.exit(1);
  }

  // Use existing tenantId if multi-tenant is disabled
  const finalTenantId = finalResponses.enableMultiTenant
    ? finalResponses.tenantId
    : envDefaults.tenantId;

  if (!finalTenantId) {
    console.log(kleur.red('\n✗ Setup cancelled - Tenant ID is required.'));
    process.exit(1);
  }

  // Create .env file
  const envContent = `# TractStack Configuration
PUBLIC_GO_BACKEND="${finalResponses.goBackend}"
PUBLIC_TENANTID="${finalTenantId}"
PRIVATE_GO_BACKEND_PATH="${finalResponses.goBackendPath.endsWith('/') ? finalResponses.goBackendPath : finalResponses.goBackendPath + '/'}"
PUBLIC_ENABLE_MULTI_TENANT="${finalResponses.enableMultiTenant ? 'true' : 'false'}"
`;

  try {
    writeFileSync('.env', envContent);
    if (hasExistingEnv) {
      console.log(kleur.green('✅ Updated .env file with new configuration'));
    } else {
      console.log(kleur.green('✅ Created .env file'));
    }
  } catch (error) {
    console.log(kleur.red('❌ Failed to create .env file:', error.message));
    process.exit(1);
  }

  // Install dependencies
  const packageManager = detectPackageManager();
  const addCommand =
    packageManager === 'pnpm' ? 'pnpm add' : `${packageManager} add`;

  // A new project starts from a package.json, and has this package among its own
  // dependencies: the release this command came from, unless --package says otherwise.
  if (newProject) {
    try {
      writeStartingPackageJson();
      console.log(kleur.green('✅ Created package.json'));
      if (packageManager === 'pnpm') {
        allowEsbuildBuild();
      }
      const own = loadOwnPackage();
      if (!projectDependsOn(own.name)) {
        const spec = packageSpec || `${own.name}@${own.version}`;
        execSync(`${addCommand} ${JSON.stringify(spec)}`, {
          stdio: 'inherit',
        });
        console.log(kleur.green(`✅ Installed ${own.name}`));
      }
    } catch (error) {
      console.log(
        kleur.red(`❌ Failed to start the new project: ${error.message}`)
      );
      process.exit(1);
    }
  }

  console.log(kleur.cyan('\nInstalling dependencies...'));
  const installManifest = loadInstallManifest();
  const dependencySpecs = formatPackageSpecs(installManifest.dependencies);
  const devDependencySpecs = formatPackageSpecs(
    installManifest.devDependencies || {}
  );

  try {
    execSync(`${addCommand} ${dependencySpecs}`, { stdio: 'inherit' });
    console.log(kleur.green('✅ TractStack dependencies installed'));

    if (devDependencySpecs) {
      execSync(`${addCommand} -D ${devDependencySpecs}`, { stdio: 'inherit' });
      console.log(kleur.green('✅ Dev dependencies installed'));
    }
  } catch (error) {
    console.log(kleur.red('❌ Failed to install dependencies'));
    console.log('Please run manually:');
    console.log(kleur.cyan(`${addCommand} ${dependencySpecs}`));
    if (devDependencySpecs) {
      console.log(kleur.cyan(`${addCommand} -D ${devDependencySpecs}`));
    }
    process.exit(1);
  }

  // Create .gitignore
  const gitignoreContent = `# Node.js dependencies
node_modules/
.pnpm-store/

# Astro build output
dist/
.astro/

# Environment variables
.env
.env.local
.env.production

# OS-specific files
.DS_Store
Thumbs.db

# Editor directories and files
.vscode/
.idea/
*.swp
*.swo

# TypeScript
*.tsbuildinfo

# Logs
logs
*.log
npm-debug.log*
yarn-debug.log*
yarn-error.log*
lerna-debug.log*

# TractStack specific
public/media/
src/content/generated/
`;

  if (!existsSync('.gitignore')) {
    writeFileSync('.gitignore', gitignoreContent);
    console.log(kleur.green('✅ Created .gitignore'));
  }

  // Create directories
  const dirs = [
    'src',
    'src/components',
    'src/layouts',
    'src/pages',
    'src/types',
    'src/utils',
    'src/stores',
    'src/hooks',
    'public',
    'public/brand',
    'public/socials',
  ];

  dirs.forEach((dir) => {
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
  });

  console.log(kleur.green('✅ Created directory structure'));

  // Remove the starter template's index.astro, when the project came from one
  const indexAstroPath = resolve('src/pages/index.astro');
  if (existsSync(indexAstroPath)) {
    unlinkSync(indexAstroPath);
    console.log(kleur.green('✅ Removed src/pages/index.astro'));
  }

  // Update Astro config
  async function updateAstroConfig() {
    const configs = ['astro.config.mjs', 'astro.config.ts'];
    let configFile = null;

    for (const config of configs) {
      if (existsSync(config)) {
        configFile = config;
        break;
      }
    }

    // A new project has none yet.
    if (!configFile) {
      configFile = 'astro.config.mjs';
    }

    try {
      let newContent;
      if (configFile.endsWith('.ts')) {
        newContent = `import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import node from '@astrojs/node';
import tractstack from 'astro-tractstack';

export default defineConfig({
  integrations: [
    react(),
    tractstack({
      includeExamples: ${finalResponses.includeExamples},
      enableMultiTenant: ${finalResponses.enableMultiTenant},
    }),
  ],
  output: 'server',
  adapter: node({
    mode: 'standalone',
  }),
});`;
      } else {
        newContent = `import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import node from '@astrojs/node';
import tractstack from 'astro-tractstack';

export default defineConfig({
  integrations: [
    react(),
    tractstack({
      includeExamples: ${finalResponses.includeExamples},
      enableMultiTenant: ${finalResponses.enableMultiTenant},
    }),
  ],
  output: 'server',
  adapter: node({
    mode: 'standalone',
  }),
});`;
      }

      writeFileSync(configFile, newContent);
      console.log(kleur.green(`✅ Updated ${configFile}`));
    } catch (error) {
      console.log(
        kleur.red(`❌ Failed to update ${configFile}: ${error.message}`)
      );
      process.exit(1);
    }
  }

  // Create prettier config
  const prettierConfig = `{
  "semi": true,
  "singleQuote": true,
  "tabWidth": 2,
  "trailingComma": "es5",
  "printWidth": 80,
  "plugins": [
    "prettier-plugin-astro",
    "prettier-plugin-tailwindcss"
  ],
  "overrides": [
    {
      "files": "*.astro",
      "options": {
        "parser": "astro"
      }
    }
  ]
}`;

  if (!existsSync('.prettierrc')) {
    writeFileSync('.prettierrc', prettierConfig);
    console.log(kleur.green('✅ Created Prettier config'));
  }

  // Create tsconfig.json
  const tsConfig = `{
    "extends": "astro/tsconfigs/strict",
    "compilerOptions": {
      "paths": { "@/*": ["./src/*"] },
      "types": ["astro/client", "node", "@types/react", "@types/react-dom", "@types/tinycolor2"]
    },
    "include": ["src/**/*", "public/**/*", "tailwind.config.cjs", "astro.d.ts"],
    "exclude": ["node_modules", "dist", ".astro"]
  }`;
  writeFileSync('tsconfig.json', tsConfig);
  console.log(kleur.green('✅ Updated tsconfig.json'));

  // Update package.json
  try {
    const pkg = JSON.parse(readFileSync('package.json', 'utf-8'));
    pkg.scripts = {
      ...pkg.scripts,
      dev: 'astro dev',
      build: 'astro build',
      format: 'prettier --write .',
      'format:check': 'prettier --check .',
    };

    writeFileSync('package.json', JSON.stringify(pkg, null, 2));
    console.log(kleur.green('✅ Updated package.json scripts'));
  } catch (error) {
    console.log(
      kleur.red(`❌ Failed to update package.json: ${error.message}`)
    );
    process.exit(1);
  }

  await updateAstroConfig();

  // Initialize TractStack integration: the first build injects its templates. With
  // --no-build the caller runs that build itself.
  if (skipBuild) {
    console.log(
      kleur.yellow(
        '⏭  Skipping the first build (--no-build): run the build to inject the TractStack templates'
      )
    );
  } else {
    try {
      console.log(kleur.cyan('🔧 Initializing TractStack integration...'));
      execSync(`${packageManager} astro build`, { stdio: 'inherit' });
      console.log(kleur.green('✅ TractStack templates injected'));
    } catch (error) {
      console.log(
        kleur.red(
          '\n❌ Setup is not finished: the first build failed. Fix the error above, then run create-tractstack again.'
        )
      );
      process.exit(1);
    }
  }

  // Success message
  console.log(kleur.green('\n🎉 TractStack setup complete!'));

  //const runCommand =
  //  packageManager === 'pnpm' ? 'pnpm run' : `${packageManager} run`;

  if (finalResponses.enableMultiTenant) {
    console.log('\n' + kleur.bold('Multi-tenant features enabled:'));
    console.log(`  • Subdomain routing middleware added`);
    console.log(
      `\n${kleur.yellow('Note:')} Make sure your Go backend has ENABLE_MULTI_TENANT=true`
    );
  }

  if (finalResponses.includeExamples) {
    console.log(`\n${kleur.bold('Example components included:')}`);
    console.log(`  • Custom components and CodeHooks`);
  }

  console.log('\n📚 Documentation: https://tractstack.org');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
