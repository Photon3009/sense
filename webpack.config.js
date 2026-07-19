import path from 'path';
import { fileURLToPath } from 'url';
import CopyPlugin from 'copy-webpack-plugin';
import MiniCssExtractPlugin from 'mini-css-extract-plugin';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default async (_, argv) => {
  const isProd = argv.mode === 'production';
  const envModule = isProd
    ? await import('./env.prod.js')
    : await import('./env.dev.js');
  const env = envModule.default;

  return {
    entry: {
      'content/index': './src/content/index.ts',
      'background/service-worker': './src/background/service-worker.ts',
      'offscreen/offscreen': './src/offscreen/offscreen.ts',
      'popup/popup': './src/popup/popup.ts',
      'sidepanel/sidepanel': './src/sidepanel/sidepanel.ts',
    },
    output: {
      path: path.resolve(__dirname, 'dist'),
      filename: '[name].js',
      clean: true,
    },
    module: {
      rules: [
        {
          test: /\.ts$/,
          use: 'ts-loader',
          exclude: /node_modules/,
        },
        {
          // Handle ?raw imports for Shadow DOM CSS injection
          resourceQuery: /raw/,
          type: 'asset/source',
        },
        {
          test: /\.css$/,
          resourceQuery: { not: [/raw/] },
          use: [MiniCssExtractPlugin.loader, 'css-loader'],
        },
      ],
    },
    resolve: {
      extensions: ['.ts', '.js'],
    },
    plugins: [
      new MiniCssExtractPlugin({
        filename: '[name].css',
      }),
      new CopyPlugin({
        patterns: [
          {
            from: 'manifest.json',
            to: 'manifest.json',
            transform(content) {
              const manifest = content.toString();
              return manifest.replace('__OAUTH_CLIENT_ID__', env.OAUTH_CLIENT_ID);
            },
          },
          { from: 'assets', to: 'assets' },
          { from: 'src/popup/index.html', to: 'popup/index.html' },
          { from: 'src/popup/popup.css', to: 'popup/popup.css' },
          { from: 'src/offscreen/offscreen.html', to: 'offscreen/offscreen.html' },
          { from: 'src/sidepanel/index.html', to: 'sidepanel/index.html' },
          { from: 'src/sidepanel/sidepanel.css', to: 'sidepanel/sidepanel.css' },
        ],
      }),
    ],
    optimization: {
      splitChunks: false,
    },
    devtool: isProd ? false : 'cheap-module-source-map',
  };
};
