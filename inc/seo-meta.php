<?php
/**
 * Dedicated SEO, Social Sharing & Technical Meta Tags Engine.
 *
 * - Manages <title>, meta description, robots, canonical, hreflang, geo, Open Graph & Twitter/X Cards.
 * - Provides crisp PNG/SVG/ICO favicons, Apple Touch Icon, and a dynamic /site.webmanifest endpoint
 *   (100% portable across domain migrations such as All-in-One WP Migration).
 * - Cleans up legacy/unnecessary WordPress <head> tags and optimizes wp-sitemap.xml + robots.txt.
 * - Registers a lightweight local ACF "SEO & Partage social" metabox for per-page overrides without Yoast.
 * - Gracefully defers meta/title/robots output if an external SEO plugin (Yoast, RankMath, SEOPress, AIOSEO) is enabled.
 *
 * Works alongside inc/seo-schema.php (which owns Schema.org JSON-LD @graph, entity resolution, and /llms.txt).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * 1. Clean up unnecessary / legacy WordPress <head> output.
 */
function js_meta_cleanup_head() {
	remove_action( 'wp_head', 'wp_generator' );
	remove_action( 'wp_head', 'rsd_link' );
	remove_action( 'wp_head', 'wlwmanifest_link' );
	remove_action( 'wp_head', 'wp_shortlink_wp_head', 10 );
	remove_action( 'template_redirect', 'wp_shortlink_header', 11 );
	remove_action( 'wp_head', 'feed_links', 2 );
	remove_action( 'wp_head', 'feed_links_extra', 3 );
	remove_action( 'wp_head', 'rest_output_link_wp_head', 10 );
	remove_action( 'wp_head', 'wp_oembed_add_discovery_links', 10 );
	remove_action( 'wp_head', 'wp_oembed_add_host_js' );

	// Take unified control of <link rel="canonical"> when no third-party SEO plugin is active.
	if ( ! function_exists( 'js_seo_has_external_plugin' ) || ! js_seo_has_external_plugin() ) {
		remove_action( 'wp_head', 'rel_canonical' );
	}
}
add_action( 'init', 'js_meta_cleanup_head', 20 );

/**
 * Remove WordPress version from RSS/generator outputs as well.
 */
add_filter( 'the_generator', '__return_empty_string' );

/**
 * 2. Register a lightweight local ACF field group for optional per-page SEO overrides.
 */
function js_meta_register_acf_fields() {
	if ( ! function_exists( 'acf_add_local_field_group' ) ) {
		return;
	}
	if ( function_exists( 'js_seo_has_external_plugin' ) && js_seo_has_external_plugin() ) {
		return;
	}

	acf_add_local_field_group( [
		'key'                   => 'group_js_seo_meta_overrides',
		'title'                 => __( 'SEO & Partage social', 'julienscheen' ),
		'fields'                => [
			[
				'key'          => 'field_js_seo_title',
				'label'        => __( 'Titre SEO personnalisé', 'julienscheen' ),
				'name'         => 'seo_title',
				'type'         => 'text',
				'instructions' => __( 'Idéalement 50 à 65 caractères. Laissez vide pour utiliser le titre automatique.', 'julienscheen' ),
				'maxlength'    => 90,
			],
			[
				'key'          => 'field_js_seo_description',
				'label'        => __( 'Meta description', 'julienscheen' ),
				'name'         => 'seo_description',
				'type'         => 'textarea',
				'rows'         => 3,
				'instructions' => __( 'Idéalement 130 à 160 caractères. Laissez vide pour utiliser l’extrait ou la description automatique.', 'julienscheen' ),
				'maxlength'    => 200,
			],
			[
				'key'           => 'field_js_seo_og_image',
				'label'         => __( 'Image de partage social (Open Graph / X)', 'julienscheen' ),
				'name'          => 'seo_og_image',
				'type'          => 'image',
				'return_format' => 'id',
				'preview_size'  => 'medium',
				'instructions'  => __( 'Format recommandé : 1200×630 px. Laissez vide pour utiliser la carte de partage par défaut du portfolio.', 'julienscheen' ),
			],
			[
				'key'           => 'field_js_seo_noindex',
				'label'         => __( 'Masquer des moteurs de recherche (noindex)', 'julienscheen' ),
				'name'          => 'seo_noindex',
				'type'          => 'true_false',
				'ui'            => 1,
				'default_value' => 0,
				'instructions'  => __( 'Activez pour empêcher l’indexation de cette page (les pages légales sont déjà en noindex par défaut).', 'julienscheen' ),
			],
		],
		'location'              => [
			[
				[
					'param'    => 'post_type',
					'operator' => '==',
					'value'    => 'page',
				],
			],
			[
				[
					'param'    => 'post_type',
					'operator' => '==',
					'value'    => 'post',
				],
			],
		],
		'position'              => 'normal',
		'style'                 => 'default',
		'label_placement'       => 'top',
		'instruction_placement' => 'label',
		'active'                => true,
	] );
}
add_action( 'acf/init', 'js_meta_register_acf_fields' );

/**
 * 3. Helpers for legal/noindex detection, default OG card, MIME detection, and social handles.
 */

/**
 * Check if a given post ID is a legal/compliance page (mentions légales, confidentialité, CGV/CGU).
 */
function js_meta_is_legal_page( $post_id = 0 ) {
	$post_id = (int) $post_id;
	if ( $post_id <= 0 ) {
		return false;
	}

	$privacy_id = (int) get_option( 'wp_page_for_privacy_policy' );
	if ( $privacy_id > 0 && $post_id === $privacy_id ) {
		return true;
	}

	$template = (string) get_page_template_slug( $post_id );
	if ( $template === 'page-legal.php' ) {
		return true;
	}

	$slug = (string) get_post_field( 'post_name', $post_id );
	$legal_slugs = [
		'mentions-legales',
		'politique-de-confidentialite',
		'politique-cookies',
		'conditions-generales',
		'cgv',
		'cgu',
	];

	return in_array( $slug, $legal_slugs, true );
}

/**
 * Determine whether the current request should be marked noindex, follow.
 */
function js_meta_should_noindex() {
	if ( is_404() || is_search() || is_author() || is_date() || is_attachment() ) {
		return true;
	}

	if ( is_singular() && ! is_front_page() ) {
		$post_id = (int) get_queried_object_id();
		if ( $post_id > 0 ) {
			if ( js_meta_is_legal_page( $post_id ) ) {
				return true;
			}
			if ( function_exists( 'get_field' ) && (bool) get_field( 'seo_noindex', $post_id ) ) {
				return true;
			}
		}
	}

	return false;
}

/**
 * Return the theme-bundled 1200x630 JPEG Open Graph cover metadata (portable across domain changes).
 */
function js_meta_get_default_og_image() {
	$rel_path = '/assets/static/seo/og-cover.jpg';
	$abs_path = get_template_directory() . $rel_path;
	if ( ! file_exists( $abs_path ) ) {
		return null;
	}

	$url  = get_template_directory_uri() . $rel_path;
	$size = @getimagesize( $abs_path );
	$w    = ( is_array( $size ) && ! empty( $size[0] ) ) ? (int) $size[0] : 1200;
	$h    = ( is_array( $size ) && ! empty( $size[1] ) ) ? (int) $size[1] : 630;

	return [
		'@type'      => 'ImageObject',
		'url'        => esc_url_raw( $url ),
		'contentUrl' => esc_url_raw( $url ),
		'width'      => $w,
		'height'     => $h,
		'caption'    => __( 'Julien Scheen — Développeur web freelance & fondateur de Grow Online (Malmedy, Belgique)', 'julienscheen' ),
	];
}

/**
 * Detect MIME type from an image URL for og:image:type.
 */
function js_meta_detect_image_mime( $url ) {
	$path = (string) wp_parse_url( (string) $url, PHP_URL_PATH );
	$ext  = strtolower( pathinfo( $path, PATHINFO_EXTENSION ) );
	$map  = [
		'jpg'  => 'image/jpeg',
		'jpeg' => 'image/jpeg',
		'png'  => 'image/png',
		'webp' => 'image/webp',
		'gif'  => 'image/gif',
		'avif' => 'image/avif',
	];

	return $map[ $ext ] ?? '';
}

/**
 * Extract an @username Twitter/X handle if a valid twitter.com or x.com URL is configured.
 */
function js_meta_extract_twitter_handle( $url ) {
	if ( ! is_string( $url ) || trim( $url ) === '' ) {
		return '';
	}
	$host = strtolower( (string) wp_parse_url( trim( $url ), PHP_URL_HOST ) );
	$host = preg_replace( '/^www\./', '', $host );
	if ( $host !== 'twitter.com' && $host !== 'x.com' ) {
		return '';
	}
	$path = trim( (string) wp_parse_url( trim( $url ), PHP_URL_PATH ), '/' );
	$seg  = explode( '/', $path )[0] ?? '';
	if ( $seg !== '' && preg_match( '/^[A-Za-z0-9_]{1,15}$/', $seg ) ) {
		return '@' . $seg;
	}

	return '';
}

/**
 * 4. Optimize <title> tag separator and parts.
 */
function js_meta_document_title_separator( $sep ) {
	if ( function_exists( 'js_seo_has_external_plugin' ) && js_seo_has_external_plugin() ) {
		return $sep;
	}
	return '—';
}
add_filter( 'document_title_separator', 'js_meta_document_title_separator', 20 );

function js_meta_filter_document_title_parts( $parts ) {
	if ( function_exists( 'js_seo_has_external_plugin' ) && js_seo_has_external_plugin() ) {
		return $parts;
	}
	if ( ! function_exists( 'js_seo_get_site_entities' ) ) {
		return $parts;
	}

	$ent = js_seo_get_site_entities();

	// Custom ACF SEO title override on singular pages or front page.
	$post_id = is_front_page() ? (int) get_option( 'page_on_front' ) : ( is_singular() ? (int) get_queried_object_id() : 0 );
	if ( $post_id > 0 && function_exists( 'get_field' ) ) {
		$custom_title = trim( (string) get_field( 'seo_title', $post_id ) );
		if ( $custom_title !== '' ) {
			return [ 'title' => js_seo_clean_text( $custom_title ) ];
		}
	}

	if ( empty( $parts['site'] ) || strcasecmp( trim( (string) $parts['site'] ), 'GO_Theme' ) === 0 ) {
		$parts['site'] = $ent['site_name'];
	}

	if ( is_front_page() ) {
		$parts['title']   = $ent['site_name'];
		$parts['tagline'] = $ent['tagline'];
		unset( $parts['site'] );
	} elseif ( is_404() ) {
		$parts['title'] = __( 'Page introuvable (404)', 'julienscheen' );
		$parts['site']  = $ent['site_name'];
		unset( $parts['tagline'] );
	} elseif ( is_search() ) {
		$parts['title'] = sprintf( __( 'Recherche : %s', 'julienscheen' ), get_search_query() );
		$parts['site']  = $ent['site_name'];
		unset( $parts['tagline'] );
	}

	return $parts;
}
add_filter( 'document_title_parts', 'js_meta_filter_document_title_parts', 20 );

/**
 * 5. Authoritative robots directives via WordPress core wp_robots (prevents duplicate meta robots tags).
 */
function js_meta_filter_wp_robots( $robots ) {
	if ( function_exists( 'js_seo_has_external_plugin' ) && js_seo_has_external_plugin() ) {
		return $robots;
	}

	// Respect WordPress "Discourage search engines" setting if switched off.
	if ( (int) get_option( 'blog_public' ) !== 1 ) {
		return $robots;
	}

	if ( js_meta_should_noindex() ) {
		return [
			'noindex' => true,
			'follow'  => true,
		];
	}

	return [
		'index'             => true,
		'follow'            => true,
		'max-snippet'       => '-1',
		'max-image-preview' => 'large',
		'max-video-preview' => '-1',
	];
}
add_filter( 'wp_robots', 'js_meta_filter_wp_robots', 20 );

/**
 * 6. Render all SEO, Social Sharing (Open Graph & Twitter/X), Technical, Geo, Favicon & Discovery tags.
 */
function js_meta_render_head_tags() {
	if ( ! function_exists( 'js_seo_get_site_entities' ) || ! function_exists( 'js_seo_get_current_page_meta' ) ) {
		return;
	}

	$ent         = js_seo_get_site_entities();
	$meta        = js_seo_get_current_page_meta();
	$theme_uri   = get_template_directory_uri();
	$theme_dir   = get_template_directory();
	$seo_dir     = $theme_dir . '/assets/static/seo';
	$seo_uri     = $theme_uri . '/assets/static/seo';
	$has_ext_seo = function_exists( 'js_seo_has_external_plugin' ) && js_seo_has_external_plugin();

	// Technical, Browser UI & GEO Discovery tags (safe even alongside external SEO plugins).
	echo "\n<!-- Technical & Brand UI Meta -->\n";
	echo '<meta name="theme-color" content="#1B204C" />' . "\n";
	echo '<meta name="color-scheme" content="light" />' . "\n";
	echo '<meta name="referrer" content="strict-origin-when-cross-origin" />' . "\n";
	echo '<meta name="format-detection" content="telephone=no" />' . "\n";
	echo '<meta name="msapplication-TileColor" content="#1B204C" />' . "\n";
	echo '<meta name="apple-mobile-web-app-title" content="' . esc_attr( $ent['site_name'] ) . '" />' . "\n";

	// Theme-bundled Favicons & Web App Manifest (fallback when WordPress Site Icon is not set).
	if ( ! has_site_icon() && is_dir( $seo_dir ) ) {
		if ( file_exists( $seo_dir . '/favicon.ico' ) ) {
			echo '<link rel="icon" href="' . esc_url( $seo_uri . '/favicon.ico' ) . '" sizes="32x32" />' . "\n";
		}
		if ( file_exists( $seo_dir . '/favicon.svg' ) ) {
			echo '<link rel="icon" href="' . esc_url( $seo_uri . '/favicon.svg' ) . '" type="image/svg+xml" />' . "\n";
		}
		if ( file_exists( $seo_dir . '/favicon-32x32.png' ) ) {
			echo '<link rel="icon" href="' . esc_url( $seo_uri . '/favicon-32x32.png' ) . '" type="image/png" sizes="32x32" />' . "\n";
		}
		if ( file_exists( $seo_dir . '/favicon-192x192.png' ) ) {
			echo '<link rel="icon" href="' . esc_url( $seo_uri . '/favicon-192x192.png' ) . '" type="image/png" sizes="192x192" />' . "\n";
		}
		if ( file_exists( $seo_dir . '/apple-touch-icon.png' ) ) {
			echo '<link rel="apple-touch-icon" href="' . esc_url( $seo_uri . '/apple-touch-icon.png' ) . '" sizes="180x180" />' . "\n";
		}
		echo '<link rel="manifest" href="' . esc_url( home_url( '/site.webmanifest' ) ) . '" />' . "\n";
	}

	// Identity & GEO (Generative Engine Optimization) discovery.
	echo '<link rel="me" href="' . esc_url( $ent['org_url'] ) . '" />' . "\n";
	if ( ! empty( $ent['same_as'] ) ) {
		foreach ( $ent['same_as'] as $profile_url ) {
			if ( rtrim( $profile_url, '/' ) !== rtrim( $ent['org_url'], '/' ) ) {
				echo '<link rel="me" href="' . esc_url( $profile_url ) . '" />' . "\n";
			}
		}
	}
	echo '<link rel="alternate" type="text/plain" title="LLMs.txt" href="' . esc_url( $ent['home_url'] . 'llms.txt' ) . '" />' . "\n";

	if ( $has_ext_seo ) {
		return;
	}

	// Core SEO Meta Tags.
	echo "\n<!-- SEO Meta Tags -->\n";
	if ( ! empty( $meta['description'] ) ) {
		echo '<meta name="description" content="' . esc_attr( $meta['description'] ) . '" />' . "\n";
	}
	echo '<meta name="author" content="' . esc_attr( $ent['person_name'] ) . '" />' . "\n";
	echo '<meta name="publisher" content="' . esc_attr( $ent['org_name'] ) . '" />' . "\n";
	echo '<meta name="copyright" content="' . esc_attr( '© ' . gmdate( 'Y' ) . ' ' . $ent['person_name'] ) . '" />' . "\n";

	// Local Geo Meta Tags (Malmedy, Province de Liège, Belgique).
	echo '<meta name="geo.region" content="BE-WLG" />' . "\n";
	echo '<meta name="geo.placename" content="Malmedy, Belgique" />' . "\n";
	echo '<meta name="geo.position" content="50.4269;6.0281" />' . "\n";
	echo '<meta name="ICBM" content="50.4269, 6.0281" />' . "\n";

	// Canonical & hreflang (omitted on 404 & internal search results).
	if ( ! is_404() && ! is_search() && ! empty( $meta['url'] ) ) {
		echo '<link rel="canonical" href="' . esc_url( $meta['url'] ) . '" />' . "\n";
		echo '<link rel="alternate" hreflang="' . esc_attr( $ent['lang_bcp47'] ) . '" href="' . esc_url( $meta['url'] ) . '" />' . "\n";
		echo '<link rel="alternate" hreflang="x-default" href="' . esc_url( $meta['url'] ) . '" />' . "\n";
	}

	// Open Graph (Facebook, LinkedIn, WhatsApp, Discord, Slack, iMessage).
	echo "\n<!-- Open Graph -->\n";
	echo '<meta property="og:locale" content="' . esc_attr( $ent['locale'] ) . '" />' . "\n";
	echo '<meta property="og:type" content="' . esc_attr( $meta['og_type'] ) . '" />' . "\n";
	echo '<meta property="og:site_name" content="' . esc_attr( $ent['site_name'] ) . '" />' . "\n";
	echo '<meta property="og:title" content="' . esc_attr( $meta['title'] ) . '" />' . "\n";
	echo '<meta property="og:description" content="' . esc_attr( $meta['description'] ) . '" />' . "\n";
	echo '<meta property="og:url" content="' . esc_url( $meta['url'] ) . '" />' . "\n";

	if ( ! empty( $meta['modified'] ) ) {
		echo '<meta property="og:updated_time" content="' . esc_attr( $meta['modified'] ) . '" />' . "\n";
	}

	if ( $meta['og_type'] === 'profile' ) {
		echo '<meta property="profile:first_name" content="' . esc_attr( $ent['given_name'] ) . '" />' . "\n";
		echo '<meta property="profile:last_name" content="' . esc_attr( $ent['family_name'] ) . '" />' . "\n";
	} elseif ( $meta['og_type'] === 'article' ) {
		if ( ! empty( $meta['published'] ) ) {
			echo '<meta property="article:published_time" content="' . esc_attr( $meta['published'] ) . '" />' . "\n";
		}
		if ( ! empty( $meta['modified'] ) ) {
			echo '<meta property="article:modified_time" content="' . esc_attr( $meta['modified'] ) . '" />' . "\n";
		}
		echo '<meta property="article:author" content="' . esc_url( $ent['home_url'] ) . '" />' . "\n";
	}

	if ( ! empty( $meta['og_image']['url'] ) ) {
		$img_url  = $meta['og_image']['url'];
		$img_mime = js_meta_detect_image_mime( $img_url );
		echo '<meta property="og:image" content="' . esc_url( $img_url ) . '" />' . "\n";
		if ( strpos( $img_url, 'https://' ) === 0 ) {
			echo '<meta property="og:image:secure_url" content="' . esc_url( $img_url ) . '" />' . "\n";
		}
		if ( $img_mime !== '' ) {
			echo '<meta property="og:image:type" content="' . esc_attr( $img_mime ) . '" />' . "\n";
		}
		if ( ! empty( $meta['og_image']['width'] ) && ! empty( $meta['og_image']['height'] ) ) {
			echo '<meta property="og:image:width" content="' . (int) $meta['og_image']['width'] . '" />' . "\n";
			echo '<meta property="og:image:height" content="' . (int) $meta['og_image']['height'] . '" />' . "\n";
		}
		if ( ! empty( $meta['og_image']['caption'] ) ) {
			echo '<meta property="og:image:alt" content="' . esc_attr( $meta['og_image']['caption'] ) . '" />' . "\n";
		}
	}

	// Twitter / X Cards.
	echo "\n<!-- Twitter / X Cards -->\n";
	$card_type = ! empty( $meta['og_image']['url'] ) ? 'summary_large_image' : 'summary';
	echo '<meta name="twitter:card" content="' . esc_attr( $card_type ) . '" />' . "\n";
	if ( ! empty( $meta['url'] ) ) {
		echo '<meta name="twitter:url" content="' . esc_url( $meta['url'] ) . '" />' . "\n";
	}
	echo '<meta name="twitter:title" content="' . esc_attr( $meta['title'] ) . '" />' . "\n";
	echo '<meta name="twitter:description" content="' . esc_attr( $meta['description'] ) . '" />' . "\n";
	if ( ! empty( $meta['og_image']['url'] ) ) {
		echo '<meta name="twitter:image" content="' . esc_url( $meta['og_image']['url'] ) . '" />' . "\n";
		if ( ! empty( $meta['og_image']['caption'] ) ) {
			echo '<meta name="twitter:image:alt" content="' . esc_attr( $meta['og_image']['caption'] ) . '" />' . "\n";
		}
	}
	$tw_handle = js_meta_extract_twitter_handle( $ent['g']['twitter'] ?? '' );
	if ( $tw_handle !== '' ) {
		echo '<meta name="twitter:site" content="' . esc_attr( $tw_handle ) . '" />' . "\n";
		echo '<meta name="twitter:creator" content="' . esc_attr( $tw_handle ) . '" />' . "\n";
	}
}
add_action( 'wp_head', 'js_meta_render_head_tags', 2 );

/**
 * 7. Serve a portable dynamic /site.webmanifest reflecting live site URL & branding.
 */
function js_meta_serve_webmanifest() {
	$req_uri = isset( $_SERVER['REQUEST_URI'] ) ? (string) $_SERVER['REQUEST_URI'] : '';
	$path    = wp_parse_url( $req_uri, PHP_URL_PATH );
	if ( $path !== '/site.webmanifest' ) {
		return;
	}

	$ent     = function_exists( 'js_seo_get_site_entities' ) ? js_seo_get_site_entities() : null;
	$name    = $ent ? $ent['site_name'] : ( get_bloginfo( 'name' ) ?: 'Julien Scheen' );
	$desc    = $ent ? $ent['site_description'] : get_bloginfo( 'description' );
	$lang    = $ent ? $ent['lang_bcp47'] : 'fr-BE';
	$seo_uri = get_template_directory_uri() . '/assets/static/seo';
	$seo_dir = get_template_directory() . '/assets/static/seo';

	$icons = [];
	if ( file_exists( $seo_dir . '/favicon-192x192.png' ) ) {
		$icons[] = [
			'src'     => $seo_uri . '/favicon-192x192.png',
			'sizes'   => '192x192',
			'type'    => 'image/png',
			'purpose' => 'any',
		];
	}
	if ( file_exists( $seo_dir . '/favicon-512x512.png' ) ) {
		$icons[] = [
			'src'     => $seo_uri . '/favicon-512x512.png',
			'sizes'   => '512x512',
			'type'    => 'image/png',
			'purpose' => 'any',
		];
	}

	$manifest = [
		'name'             => $name . ' — Portfolio',
		'short_name'       => $name,
		'description'      => $desc,
		'lang'             => $lang,
		'start_url'        => '/',
		'scope'            => '/',
		'display'          => 'browser',
		'background_color' => '#FFFFFF',
		'theme_color'      => '#1B204C',
		'icons'            => $icons,
	];

	status_header( 200 );
	header( 'Content-Type: application/manifest+json; charset=utf-8' );
	header( 'Cache-Control: public, max-age=86400' );
	echo wp_json_encode( $manifest, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT ) . "\n";
	exit;
}
add_action( 'parse_request', 'js_meta_serve_webmanifest', 1 );

/**
 * 8. Optimize WordPress core XML Sitemap & robots.txt for a clean one-page portfolio.
 */

/**
 * Disable user/author and taxonomy sitemaps (avoids exposing author slugs and empty archives).
 */
function js_meta_filter_sitemap_providers( $provider, $name ) {
	if ( function_exists( 'js_seo_has_external_plugin' ) && js_seo_has_external_plugin() ) {
		return $provider;
	}
	if ( in_array( $name, [ 'users', 'taxonomies' ], true ) ) {
		return false;
	}
	return $provider;
}
add_filter( 'wp_sitemaps_add_provider', 'js_meta_filter_sitemap_providers', 10, 2 );

/**
 * Exclude noindex pages (legal pages and manually marked seo_noindex posts) from wp-sitemap.xml.
 */
function js_meta_filter_sitemap_posts_query( $args, $post_type ) {
	if ( function_exists( 'js_seo_has_external_plugin' ) && js_seo_has_external_plugin() ) {
		return $args;
	}

	$exclude_ids = isset( $args['post__not_in'] ) && is_array( $args['post__not_in'] ) ? $args['post__not_in'] : [];

	if ( $post_type === 'page' ) {
		$all_pages = get_posts( [
			'post_type'      => 'page',
			'post_status'    => 'publish',
			'posts_per_page' => -1,
			'fields'         => 'ids',
		] );
		foreach ( $all_pages as $pid ) {
			if ( js_meta_is_legal_page( $pid ) ) {
				$exclude_ids[] = (int) $pid;
			}
		}
	}

	// Exclude any post/page flagged with ACF seo_noindex = 1.
	$noindex_ids = get_posts( [
		'post_type'      => $post_type,
		'post_status'    => 'publish',
		'posts_per_page' => -1,
		'fields'         => 'ids',
		'meta_key'       => 'seo_noindex',
		'meta_value'     => '1',
	] );
	foreach ( $noindex_ids as $nid ) {
		$exclude_ids[] = (int) $nid;
	}

	if ( ! empty( $exclude_ids ) ) {
		$args['post__not_in'] = array_values( array_unique( $exclude_ids ) );
	}

	return $args;
}
add_filter( 'wp_sitemaps_posts_query_args', 'js_meta_filter_sitemap_posts_query', 10, 2 );

/**
 * Clean robots.txt with internal search disallow and explicit XML sitemap declaration.
 */
function js_meta_filter_robots_txt( $output, $public ) {
	if ( function_exists( 'js_seo_has_external_plugin' ) && js_seo_has_external_plugin() ) {
		return $output;
	}
	if ( ! $public ) {
		return $output;
	}

	$lines   = [];
	$lines[] = 'User-agent: *';
	$lines[] = 'Disallow: /wp-admin/';
	$lines[] = 'Allow: /wp-admin/admin-ajax.php';
	$lines[] = 'Disallow: /*?s=';
	$lines[] = 'Disallow: /search/';
	$lines[] = '';
	$lines[] = 'Sitemap: ' . esc_url_raw( home_url( '/wp-sitemap.xml' ) );

	return implode( "\n", $lines ) . "\n";
}
add_filter( 'robots_txt', 'js_meta_filter_robots_txt', 20, 2 );
