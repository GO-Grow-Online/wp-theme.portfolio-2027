<?php
/**
 * SEO, GEO & Schema.org Structured Data Engine.
 *
 * - Outputs a connected Schema.org JSON-LD @graph (WebSite, Person, ProfessionalService/Organization,
 *   ProfilePage/WebPage, BlogPosting, ItemList/CreativeWork portfolio, FAQPage, BreadcrumbList, Speakable).
 * - Outputs SEO/GEO meta tags (meta description, Open Graph, Twitter Cards, theme-color, llms.txt discovery).
 * - Exposes a dynamic /llms.txt endpoint tailored for generative search engines (GEO).
 * - Exposes structured identifiers to Timber templates for consistent HTML5 Microdata.
 * - Gracefully avoids duplicating meta/OG tags if a third-party SEO plugin (Yoast, RankMath, SEOPress, AIOSEO) is enabled later.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Detect whether a major third-party SEO plugin already manages meta tags.
 */
function js_seo_has_external_plugin() {
	return defined( 'WPSEO_VERSION' )
		|| defined( 'RANK_MATH_VERSION' )
		|| defined( 'SEOPRESS_VERSION' )
		|| defined( 'AIOSEO_VERSION' );
}

/**
 * Clean text extracted from ACF/Gutenberg blocks (strip shortcodes like [icon ...], HTML, extra whitespace).
 */
function js_seo_clean_text( $text, $max_len = 0 ) {
	if ( ! is_string( $text ) || $text === '' ) {
		return '';
	}
	// Strip decorative icon shortcodes, expand data shortcodes ([company], [email], [phone], [address]), then strip any leftover shortcodes.
	$text = preg_replace( '/\[icon\b[^\]]*\]/i', '', $text );
	if ( strpos( $text, '[' ) !== false ) {
		$text = do_shortcode( $text );
	}
	$text = strip_shortcodes( $text );
	$text = wp_strip_all_tags( $text );
	$text = html_entity_decode( $text, ENT_QUOTES | ENT_HTML5, 'UTF-8' );
	$text = preg_replace( '/\s+/u', ' ', trim( $text ) );

	if ( $max_len > 0 && mb_strlen( $text, 'UTF-8' ) > $max_len ) {
		$cut = mb_substr( $text, 0, $max_len - 1, 'UTF-8' );
		$last_space = mb_strrpos( $cut, ' ', 0, 'UTF-8' );
		if ( $last_space !== false && $last_space > (int) ( $max_len * 0.65 ) ) {
			$cut = mb_substr( $cut, 0, $last_space, 'UTF-8' );
		}
		$text = rtrim( $cut, " ,.;:-" ) . '…';
	}

	return $text;
}

/**
 * Normalize an ACF date value (Ymd, Y-m-d, d/m/Y, or YYYY) into ISO 8601 + year parts.
 */
function js_seo_normalize_date( $raw ) {
	$val = trim( (string) $raw );
	if ( $val === '' ) {
		return [ 'iso' => '', 'year' => '' ];
	}
	if ( preg_match( '/^(\d{4})(\d{2})(\d{2})$/', $val, $m ) ) {
		return [ 'iso' => "{$m[1]}-{$m[2]}-{$m[3]}", 'year' => $m[1] ];
	}
	if ( preg_match( '/^(\d{4})-(\d{2})-(\d{2})/', $val, $m ) ) {
		return [ 'iso' => "{$m[1]}-{$m[2]}-{$m[3]}", 'year' => $m[1] ];
	}
	if ( preg_match( '/^(\d{2})\/(\d{2})\/(\d{4})$/', $val, $m ) ) {
		return [ 'iso' => "{$m[3]}-{$m[2]}-{$m[1]}", 'year' => $m[3] ];
	}
	if ( preg_match( '/^(\d{4})$/', $val, $m ) ) {
		return [ 'iso' => $m[1], 'year' => $m[1] ];
	}
	$ts = strtotime( $val );
	if ( $ts !== false ) {
		return [ 'iso' => gmdate( 'Y-m-d', $ts ), 'year' => gmdate( 'Y', $ts ) ];
	}
	return [ 'iso' => $val, 'year' => '' ];
}

/**
 * Build a clean ImageObject array from a WordPress attachment ID or ACF image array.
 */
function js_seo_image_object( $img, $id_uri = '', $fallback_caption = '' ) {
	$attachment_id = 0;
	$url           = '';
	$width         = 0;
	$height        = 0;
	$alt           = '';

	if ( is_numeric( $img ) ) {
		$attachment_id = (int) $img;
	} elseif ( is_array( $img ) ) {
		if ( ! empty( $img['ID'] ) ) {
			$attachment_id = (int) $img['ID'];
		} elseif ( ! empty( $img['id'] ) ) {
			$attachment_id = (int) $img['id'];
		}
		if ( ! empty( $img['url'] ) ) {
			$url = $img['url'];
		}
		if ( ! empty( $img['width'] ) ) {
			$width = (int) $img['width'];
		}
		if ( ! empty( $img['height'] ) ) {
			$height = (int) $img['height'];
		}
		if ( ! empty( $img['alt'] ) ) {
			$alt = $img['alt'];
		}
	}

	if ( $attachment_id > 0 ) {
		$src = wp_get_attachment_image_src( $attachment_id, 'full' );
		if ( is_array( $src ) && ! empty( $src[0] ) ) {
			$url = $src[0];
			if ( ! empty( $src[1] ) && (int) $src[1] > 1 ) {
				$width = (int) $src[1];
			}
			if ( ! empty( $src[2] ) && (int) $src[2] > 1 ) {
				$height = (int) $src[2];
			}
		} elseif ( empty( $url ) ) {
			$url = (string) wp_get_attachment_url( $attachment_id );
		}

		if ( $alt === '' ) {
			$alt = (string) get_post_meta( $attachment_id, '_wp_attachment_image_alt', true );
		}
		if ( $alt === '' ) {
			$att_post = get_post( $attachment_id );
			if ( $att_post && ! empty( $att_post->post_title ) ) {
				$alt = $att_post->post_title;
			}
		}
	}

	if ( empty( $url ) ) {
		return null;
	}

	$obj = [
		'@type'      => 'ImageObject',
		'url'        => esc_url_raw( $url ),
		'contentUrl' => esc_url_raw( $url ),
	];

	if ( $id_uri !== '' ) {
		$obj['@id'] = $id_uri;
	}
	if ( $width > 1 && $height > 1 ) {
		$obj['width']  = $width;
		$obj['height'] = $height;
	}
	$caption = trim( $alt !== '' ? $alt : $fallback_caption );
	if ( $caption !== '' ) {
		$obj['caption'] = $caption;
	}

	return $obj;
}

/**
 * Return true if an image URL points to a raster format suitable for OpenGraph/Twitter cards.
 */
function js_seo_is_raster_image_url( $url ) {
	if ( ! is_string( $url ) || $url === '' ) {
		return false;
	}
	return ! preg_match( '/\.svg(\?.*)?$/i', $url );
}

/**
 * Extract structured data from Gutenberg / ACF blocks of a given post.
 */
function js_seo_extract_blocks_data( $post_id ) {
	static $cache = [];
	$post_id = (int) $post_id;
	if ( isset( $cache[ $post_id ] ) ) {
		return $cache[ $post_id ];
	}

	$result = [
		'references'     => [],
		'faqs'           => [],
		'services'       => [],
		'sections'       => [],
		'first_raster'   => null,
		'portrait_img'   => null,
		'grow_online_img'=> null,
		'has_contact'    => false,
		'has_hero'       => false,
	];

	$post = get_post( $post_id );
	if ( ! $post || empty( $post->post_content ) ) {
		$cache[ $post_id ] = $result;
		return $result;
	}

	$walk = function ( $blocks ) use ( &$walk, &$result ) {
		foreach ( $blocks as $block ) {
			if ( ! is_array( $block ) ) {
				continue;
			}
			$name = isset( $block['blockName'] ) ? (string) $block['blockName'] : '';
			$data = ( isset( $block['attrs']['data'] ) && is_array( $block['attrs']['data'] ) )
				? $block['attrs']['data']
				: [];

			if ( $name === 'acf/hero-fp' ) {
				$result['has_hero'] = true;
			}

			if ( $name === 'acf/contact' ) {
				$result['has_contact'] = true;
			}

			// Extract content-media / solo-content sections & portraits.
			if ( $name === 'acf/content-media' || $name === 'acf/solo-content' ) {
				$title = js_seo_clean_text( $data['content_main_title'] ?? ( $data['title_main_title'] ?? '' ) );
				$st    = js_seo_clean_text( $data['content_st'] ?? ( $data['title_st'] ?? '' ) );
				$body  = js_seo_clean_text( $data['content_ctn'] ?? ( $data['content1'] ?? '' ) );
				$anchor = isset( $block['attrs']['anchor'] ) ? sanitize_title( $block['attrs']['anchor'] ) : '';

				if ( $title !== '' || $body !== '' ) {
					$result['sections'][] = [
						'anchor' => $anchor,
						'kicker' => $st,
						'title'  => $title,
						'body'   => $body,
					];
				}

				if ( ! empty( $data['media_img'] ) ) {
					$img_obj = js_seo_image_object( $data['media_img'] );
					if ( $img_obj && js_seo_is_raster_image_url( $img_obj['url'] ) ) {
						if ( ! $result['first_raster'] ) {
							$result['first_raster'] = $img_obj;
						}
						if ( $anchor === 'grow-online' && ! $result['grow_online_img'] ) {
							$result['grow_online_img'] = $img_obj;
						}
					}
				}

				if ( ! empty( $data['content_btn_img'] ) && ! $result['portrait_img'] ) {
					$btn_img = js_seo_image_object( $data['content_btn_img'] );
					if ( $btn_img && js_seo_is_raster_image_url( $btn_img['url'] ) ) {
						if ( $anchor === 'a-propos' || stripos( $btn_img['caption'] ?? '', 'Julien' ) !== false ) {
							$result['portrait_img'] = $btn_img;
						}
					}
				}
			}

			// Extract portfolio items from acf/references.
			if ( $name === 'acf/references' ) {
				$count = isset( $data['refs'] ) ? (int) $data['refs'] : 0;
				for ( $i = 0; $i < $count; $i++ ) {
					$r_title   = js_seo_clean_text( $data[ "refs_{$i}_title" ] ?? '' );
					$r_desc    = js_seo_clean_text( $data[ "refs_{$i}_desc" ] ?? '' );
					$r_date    = js_seo_normalize_date( $data[ "refs_{$i}_date" ] ?? '' );
					$r_context = js_seo_clean_text( $data[ "refs_{$i}_context" ] ?? '' );
					$r_link    = $data[ "refs_{$i}_link" ] ?? '';
					$r_url     = ( is_array( $r_link ) && ! empty( $r_link['url'] ) ) ? esc_url_raw( $r_link['url'] ) : '';
					$r_img     = ! empty( $data[ "refs_{$i}_img" ] ) ? js_seo_image_object( $data[ "refs_{$i}_img" ], '', $r_title ) : null;

					if ( $r_img && js_seo_is_raster_image_url( $r_img['url'] ) && ! $result['first_raster'] ) {
						$result['first_raster'] = $r_img;
					}

					if ( $r_title !== '' ) {
						$result['references'][] = [
							'title'     => $r_title,
							'desc'      => $r_desc,
							'date_iso'  => $r_date['iso'],
							'date_year' => $r_date['year'],
							'context'   => $r_context,
							'url'       => $r_url,
							'image'     => $r_img,
						];
					}
				}
			}

			// Extract service/feature cards from acf/card-list.
			if ( $name === 'acf/card-list' ) {
				$count = isset( $data['card_rep'] ) ? (int) $data['card_rep'] : 0;
				for ( $i = 0; $i < $count; $i++ ) {
					$c_title = js_seo_clean_text( $data[ "card_rep_{$i}_title" ] ?? '' );
					$c_desc  = js_seo_clean_text( $data[ "card_rep_{$i}_content" ] ?? '' );
					if ( $c_title !== '' ) {
						$result['services'][] = [
							'name'        => $c_title,
							'description' => $c_desc,
						];
					}
				}
			}

			// Extract FAQ items if a collapses repeater is used on the block.
			if ( ! empty( $data['collapses'] ) && is_numeric( $data['collapses'] ) ) {
				$count = (int) $data['collapses'];
				for ( $i = 0; $i < $count; $i++ ) {
					$q = js_seo_clean_text( $data[ "collapses_{$i}_main_title" ] ?? '' );
					$a = js_seo_clean_text( $data[ "collapses_{$i}_ctn" ] ?? '' );
					if ( $q !== '' && $a !== '' ) {
						$result['faqs'][] = [
							'question' => $q,
							'answer'   => $a,
						];
					}
				}
			}

			if ( ! empty( $block['innerBlocks'] ) ) {
				$walk( $block['innerBlocks'] );
			}
		}
	};

	$walk( parse_blocks( $post->post_content ) );

	$cache[ $post_id ] = $result;
	return $result;
}

/**
 * Resolve core site, person, and organization entity info from WP + ACF options.
 */
function js_seo_get_site_entities() {
	static $entities = null;
	if ( $entities !== null ) {
		return $entities;
	}

	$g           = function_exists( 'get_fields' ) ? ( get_fields( 'options' ) ?: [] ) : [];
	$home_url    = trailingslashit( home_url( '/' ) );
	$home_host   = wp_parse_url( $home_url, PHP_URL_HOST );
	$person_name = ! empty( $g['name'] ) ? trim( (string) $g['name'] ) : 'Julien Scheen';

	$name_parts  = preg_split( '/\s+/u', $person_name, 2 );
	$given_name  = $name_parts[0] ?? 'Julien';
	$family_name = $name_parts[1] ?? 'Scheen';

	$raw_blogname = trim( (string) get_bloginfo( 'name' ) );
	$site_name    = ( $raw_blogname === '' || strcasecmp( $raw_blogname, 'GO_Theme' ) === 0 )
		? $person_name
		: $raw_blogname;

	$raw_tagline = trim( (string) get_bloginfo( 'description' ) );
	$tagline     = $raw_tagline !== ''
		? $raw_tagline
		: __( 'Développeur web freelance & fondateur de Grow Online', 'julienscheen' );

	$locale     = get_locale() ?: 'fr_BE';
	$lang_bcp47 = str_replace( '_', '-', $locale );

	$email   = ! empty( $g['email'] ) ? sanitize_email( $g['email'] ) : '';
	$phone   = ! empty( $g['phone'] ) ? trim( (string) $g['phone'] ) : '';
	$address = ! empty( $g['address'] ) ? trim( (string) $g['address'] ) : '';

	// Collect and deduplicate external sameAs profile URLs (canonicalize Grow Online & skip empty/self/local URLs).
	$org_url     = 'https://www.grow-online.be/';
	$raw_socials = [
		$org_url,
		$g['linkedin']  ?? '',
		$g['github']    ?? '',
		$g['twitter']   ?? '',
		$g['instagram'] ?? '',
		$g['facebook']  ?? '',
		$g['tik_tok']   ?? '',
		$g['pinterest'] ?? '',
	];
	$same_as     = [];
	$seen_norm   = [];
	foreach ( $raw_socials as $social_url ) {
		if ( ! is_string( $social_url ) || $social_url === '' ) {
			continue;
		}
		$clean = esc_url_raw( trim( $social_url ) );
		if ( ! $clean || ! preg_match( '#^https?://#i', $clean ) ) {
			continue;
		}
		$host = wp_parse_url( $clean, PHP_URL_HOST );
		if ( ! $host || $host === $home_host || preg_match( '/\.(ddev\.site|local|test)$/i', $host ) ) {
			continue;
		}
		$host_norm = strtolower( preg_replace( '/^www\./i', '', $host ) );
		$path_norm = rtrim( (string) wp_parse_url( $clean, PHP_URL_PATH ), '/' );
		$norm      = $host_norm . strtolower( $path_norm );
		if ( ! isset( $seen_norm[ $norm ] ) ) {
			$seen_norm[ $norm ] = true;
			$same_as[]          = $clean;
		}
	}

	// Front-page blocks give us portrait & agency media dynamically.
	$front_page_id = (int) get_option( 'page_on_front' );
	$front_blocks  = $front_page_id > 0 ? js_seo_extract_blocks_data( $front_page_id ) : [];

	$org_logo = null;
	if ( ! empty( $g['logo'] ) ) {
		$org_logo = js_seo_image_object( $g['logo'], $home_url . '#logo', 'Grow Online' );
	} elseif ( ! empty( $g['logo_solo'] ) ) {
		$org_logo = js_seo_image_object( $g['logo_solo'], $home_url . '#logo', 'Grow Online' );
	}

	$person_image = ! empty( $front_blocks['portrait_img'] ) ? $front_blocks['portrait_img'] : null;
	if ( ! $person_image ) {
		$pp_ids = get_posts( [
			'post_type'      => 'attachment',
			'post_status'    => 'inherit',
			'name'           => 'pp',
			'posts_per_page' => 1,
			'fields'         => 'ids',
		] );
		if ( ! empty( $pp_ids[0] ) ) {
			$person_image = js_seo_image_object( (int) $pp_ids[0] );
		}
	}
	if ( $person_image ) {
		$person_image['@id'] = $home_url . '#person-image';
	}

	$grow_online_img = ! empty( $front_blocks['grow_online_img'] ) ? $front_blocks['grow_online_img'] : null;

	$site_description = sprintf(
		/* translators: 1: freelancer name */
		__( '%1$s, développeur web freelance en Belgique et fondateur de Grow Online. Création de sites web sur-mesure, performants et interactifs (WordPress, développement front-end, expériences créatives & SEO).', 'julienscheen' ),
		$person_name
	);

	$entities = [
		'g'                => $g,
		'home_url'         => $home_url,
		'site_name'        => $site_name,
		'tagline'          => $tagline,
		'site_description' => $site_description,
		'locale'           => $locale,
		'lang_bcp47'       => $lang_bcp47,
		'person_name'      => $person_name,
		'given_name'       => $given_name,
		'family_name'      => $family_name,
		'job_title'        => __( 'Développeur web freelance & fondateur de Grow Online', 'julienscheen' ),
		'email'            => $email,
		'phone'            => $phone,
		'address'          => $address,
		'same_as'          => $same_as,
		'org_name'         => 'Grow Online',
		'org_url'          => $org_url,
		'org_logo'         => $org_logo,
		'org_image'        => $grow_online_img,
		'person_image'     => $person_image,
		'front_page_id'    => $front_page_id,
		'front_blocks'     => $front_blocks,
		'ids'              => [
			'website'      => $home_url . '#website',
			'person'       => $home_url . '#person',
			'organization' => $home_url . '#organization',
			'portfolio'    => $home_url . '#portfolio',
		],
	];

	return $entities;
}

/**
 * Determine canonical URL, title, description, primary Schema type, and OG image for the current request.
 */
function js_seo_get_current_page_meta() {
	static $meta = null;
	if ( $meta !== null ) {
		return $meta;
	}

	$ent        = js_seo_get_site_entities();
	$home_url   = $ent['home_url'];
	$url        = $home_url;
	$title      = $ent['site_name'] . ' — ' . $ent['tagline'];
	$desc       = $ent['site_description'];
	$og_type    = 'website';
	$schema_type= 'WebPage';
	$post_id    = 0;
	$og_image   = null;
	$published  = '';
	$modified   = '';

	if ( is_front_page() ) {
		$post_id     = (int) get_option( 'page_on_front' );
		$url         = $home_url;
		$og_type     = 'profile';
		$schema_type = 'ProfilePage';
		$title       = $ent['site_name'] . ' — ' . $ent['tagline'];
		$desc        = $ent['site_description'];
		if ( $post_id > 0 ) {
			$published = get_the_date( DATE_W3C, $post_id ) ?: '';
			$modified  = get_the_modified_date( DATE_W3C, $post_id ) ?: '';
		}
	} elseif ( is_singular() ) {
		$post_id   = (int) get_queried_object_id();
		$post      = get_post( $post_id );
		$url       = get_permalink( $post_id ) ?: $home_url;
		$p_title   = $post ? js_seo_clean_text( get_the_title( $post_id ) ) : $ent['site_name'];
		$title     = $p_title . ' — ' . $ent['site_name'];
		$published = get_the_date( DATE_W3C, $post_id ) ?: '';
		$modified  = get_the_modified_date( DATE_W3C, $post_id ) ?: '';

		if ( is_singular( 'post' ) ) {
			$og_type     = 'article';
			$schema_type = 'WebPage';
		} else {
			$og_type     = 'website';
			$schema_type = 'WebPage';
		}

		// Build description from excerpt, custom field, or page text.
		$custom_desc = function_exists( 'get_field' ) ? (string) get_field( 'seo_description', $post_id ) : '';
		if ( trim( $custom_desc ) !== '' ) {
			$desc = js_seo_clean_text( $custom_desc, 160 );
		} elseif ( $post && ! empty( $post->post_excerpt ) ) {
			$desc = js_seo_clean_text( $post->post_excerpt, 160 );
		} elseif ( $post && ! empty( $post->post_content ) ) {
			$extracted = js_seo_clean_text( $post->post_content, 160 );
			if ( $extracted !== '' ) {
				$desc = $extracted;
			}
		}
	} elseif ( is_404() ) {
		$url         = home_url( add_query_arg( [], $GLOBALS['wp']->request ?? '' ) );
		$title       = __( 'Page introuvable (404)', 'julienscheen' ) . ' — ' . $ent['site_name'];
		$desc        = __( "La page demandée n'existe pas ou a été déplacée.", 'julienscheen' );
		$schema_type = 'WebPage';
	} elseif ( is_search() ) {
		$query       = get_search_query();
		$url         = get_search_link( $query );
		$title       = sprintf( __( 'Recherche : %s', 'julienscheen' ), $query ) . ' — ' . $ent['site_name'];
		$desc        = sprintf( __( 'Résultats de recherche pour « %1$s » sur le site de %2$s.', 'julienscheen' ), $query, $ent['site_name'] );
		$schema_type = 'SearchResultsPage';
	} elseif ( is_archive() ) {
		$url         = home_url( trailingslashit( $GLOBALS['wp']->request ?? '' ) );
		$a_title     = js_seo_clean_text( get_the_archive_title() );
		$title       = $a_title . ' — ' . $ent['site_name'];
		$a_desc      = js_seo_clean_text( get_the_archive_description(), 160 );
		$desc        = $a_desc !== '' ? $a_desc : $ent['site_description'];
		$schema_type = is_author() ? 'ProfilePage' : 'CollectionPage';
	}

	// Pick best raster OG image (featured image -> block image -> Grow Online preview -> portrait -> site icon).
	if ( $post_id > 0 && has_post_thumbnail( $post_id ) ) {
		$thumb = js_seo_image_object( get_post_thumbnail_id( $post_id ), '', $title );
		if ( $thumb && js_seo_is_raster_image_url( $thumb['url'] ) ) {
			$og_image = $thumb;
		}
	}
	if ( ! $og_image && $post_id > 0 ) {
		$bdata = js_seo_extract_blocks_data( $post_id );
		if ( ! empty( $bdata['first_raster'] ) ) {
			$og_image = $bdata['first_raster'];
		} elseif ( ! empty( $bdata['portrait_img'] ) ) {
			$og_image = $bdata['portrait_img'];
		}
	}
	if ( ! $og_image && ! empty( $ent['org_image'] ) ) {
		$og_image = $ent['org_image'];
	}
	if ( ! $og_image && ! empty( $ent['person_image'] ) ) {
		$og_image = $ent['person_image'];
	}
	if ( ! $og_image ) {
		$site_icon_id = (int) get_option( 'site_icon' );
		if ( $site_icon_id > 0 ) {
			$icon_obj = js_seo_image_object( $site_icon_id, '', $ent['site_name'] );
			if ( $icon_obj && js_seo_is_raster_image_url( $icon_obj['url'] ) ) {
				$og_image = $icon_obj;
			}
		}
	}

	$meta = [
		'post_id'     => $post_id,
		'url'         => $url,
		'title'       => $title,
		'description' => $desc,
		'og_type'     => $og_type,
		'schema_type' => $schema_type,
		'og_image'    => $og_image,
		'published'   => $published,
		'modified'    => $modified,
	];

	return $meta;
}

/**
 * Ensure <title> never renders the starter placeholder "GO_Theme".
 */
function js_seo_filter_document_title_parts( $parts ) {
	if ( js_seo_has_external_plugin() ) {
		return $parts;
	}

	$ent = js_seo_get_site_entities();

	if ( empty( $parts['site'] ) || strcasecmp( trim( $parts['site'] ), 'GO_Theme' ) === 0 ) {
		$parts['site'] = $ent['site_name'];
	}

	if ( is_front_page() ) {
		$parts['title']   = $ent['site_name'];
		$parts['tagline'] = $ent['tagline'];
		unset( $parts['site'] );
	}

	return $parts;
}
add_filter( 'document_title_parts', 'js_seo_filter_document_title_parts', 20 );

/**
 * Output meta description, Open Graph, Twitter Cards, theme-color, and GEO llms.txt discovery link.
 */
function js_seo_render_meta_tags() {
	$ent  = js_seo_get_site_entities();
	$meta = js_seo_get_current_page_meta();

	echo "\n<!-- SEO / GEO Discovery -->\n";
	echo '<meta name="theme-color" content="#1B204C" />' . "\n";
	echo '<link rel="me" href="' . esc_url( $ent['org_url'] ) . '" />' . "\n";
	echo '<link rel="alternate" type="text/plain" title="LLMs.txt" href="' . esc_url( $ent['home_url'] . 'llms.txt' ) . '" />' . "\n";

	if ( js_seo_has_external_plugin() ) {
		return;
	}

	if ( ! empty( $meta['description'] ) ) {
		echo '<meta name="description" content="' . esc_attr( $meta['description'] ) . '" />' . "\n";
	}
	echo '<meta name="author" content="' . esc_attr( $ent['person_name'] ) . '" />' . "\n";

	// Avoid indexing 404 & internal search result pages when site is public.
	if ( ( is_404() || is_search() ) && (int) get_option( 'blog_public' ) === 1 ) {
		echo '<meta name="robots" content="noindex, follow" />' . "\n";
	}

	// Open Graph.
	echo '<meta property="og:locale" content="' . esc_attr( $ent['locale'] ) . '" />' . "\n";
	echo '<meta property="og:type" content="' . esc_attr( $meta['og_type'] ) . '" />' . "\n";
	echo '<meta property="og:site_name" content="' . esc_attr( $ent['site_name'] ) . '" />' . "\n";
	echo '<meta property="og:title" content="' . esc_attr( $meta['title'] ) . '" />' . "\n";
	echo '<meta property="og:description" content="' . esc_attr( $meta['description'] ) . '" />' . "\n";
	echo '<meta property="og:url" content="' . esc_url( $meta['url'] ) . '" />' . "\n";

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
	}

	if ( ! empty( $meta['og_image'] ) ) {
		echo '<meta property="og:image" content="' . esc_url( $meta['og_image']['url'] ) . '" />' . "\n";
		if ( ! empty( $meta['og_image']['width'] ) && ! empty( $meta['og_image']['height'] ) ) {
			echo '<meta property="og:image:width" content="' . (int) $meta['og_image']['width'] . '" />' . "\n";
			echo '<meta property="og:image:height" content="' . (int) $meta['og_image']['height'] . '" />' . "\n";
		}
		if ( ! empty( $meta['og_image']['caption'] ) ) {
			echo '<meta property="og:image:alt" content="' . esc_attr( $meta['og_image']['caption'] ) . '" />' . "\n";
		}
	}

	// Twitter / X Cards.
	$card_type = ! empty( $meta['og_image'] ) ? 'summary_large_image' : 'summary';
	echo '<meta name="twitter:card" content="' . esc_attr( $card_type ) . '" />' . "\n";
	echo '<meta name="twitter:title" content="' . esc_attr( $meta['title'] ) . '" />' . "\n";
	echo '<meta name="twitter:description" content="' . esc_attr( $meta['description'] ) . '" />' . "\n";
	if ( ! empty( $meta['og_image'] ) ) {
		echo '<meta name="twitter:image" content="' . esc_url( $meta['og_image']['url'] ) . '" />' . "\n";
		if ( ! empty( $meta['og_image']['caption'] ) ) {
			echo '<meta name="twitter:image:alt" content="' . esc_attr( $meta['og_image']['caption'] ) . '" />' . "\n";
		}
	}
}
add_action( 'wp_head', 'js_seo_render_meta_tags', 2 );

/**
 * Build the connected Schema.org JSON-LD @graph for the current page.
 */
function js_seo_build_schema_graph() {
	$ent        = js_seo_get_site_entities();
	$meta       = js_seo_get_current_page_meta();
	$ids        = $ent['ids'];
	$home_url   = $ent['home_url'];
	$page_url   = $meta['url'];
	$webpage_id = $page_url . '#webpage';
	$crumb_id   = $page_url . '#breadcrumb';

	$graph = [];

	// 1. WebSite
	$website = [
		'@type'           => 'WebSite',
		'@id'             => $ids['website'],
		'url'             => $home_url,
		'name'            => $ent['site_name'],
		'alternateName'   => $ent['person_name'] . ' — Portfolio',
		'description'     => $ent['site_description'],
		'inLanguage'      => $ent['lang_bcp47'],
		'publisher'       => [ '@id' => $ids['organization'] ],
		'author'          => [ '@id' => $ids['person'] ],
		'creator'         => [ '@id' => $ids['person'] ],
		'copyrightHolder' => [ '@id' => $ids['person'] ],
		'potentialAction' => [
			'@type'       => 'SearchAction',
			'target'      => [
				'@type'       => 'EntryPoint',
				'urlTemplate' => $home_url . '?s={search_term_string}',
			],
			'query-input' => 'required name=search_term_string',
		],
	];
	$graph[] = $website;

	// 2. Person (Primary entity — Julien Scheen)
	$person = [
		'@type'         => 'Person',
		'@id'           => $ids['person'],
		'name'          => $ent['person_name'],
		'givenName'     => $ent['given_name'],
		'familyName'    => $ent['family_name'],
		'url'           => $home_url,
		'jobTitle'      => $ent['job_title'],
		'description'   => $ent['site_description'],
		'worksFor'      => [ '@id' => $ids['organization'] ],
		'owns'          => [ '@id' => $ids['organization'] ],
		'affiliation'   => [ '@id' => $ids['organization'] ],
		'brand'         => [ '@id' => $ids['organization'] ],
		'knowsLanguage' => [ 'fr', 'en' ],
		'knowsAbout'    => [
			'Développement web',
			'WordPress',
			'PHP',
			'Timber / Twig',
			'JavaScript',
			'HTML5 & CSS3 / SCSS',
			'WebGL & animations interactives',
			'Éco-conception web',
			'Création de sites web sur-mesure',
			'Performance web (Core Web Vitals)',
			'SEO technique & GEO',
			'Accessibilité web',
		],
		'nationality'   => [
			'@type' => 'Country',
			'name'  => 'Belgique',
		],
		'homeLocation'  => [
			'@type'   => 'Place',
			'name'    => 'Malmedy, Belgique',
			'address' => [
				'@type'           => 'PostalAddress',
				'addressLocality' => 'Malmedy',
				'addressRegion'   => 'Wallonie',
				'addressCountry'  => 'BE',
			],
		],
	];

	if ( $ent['email'] !== '' ) {
		$person['email'] = 'mailto:' . $ent['email'];
	}
	if ( $ent['phone'] !== '' ) {
		$person['telephone'] = $ent['phone'];
	}
	if ( $ent['address'] !== '' ) {
		$person['homeLocation']['address']['streetAddress'] = $ent['address'];
	}
	if ( ! empty( $ent['person_image'] ) ) {
		$person['image'] = $ent['person_image'];
	}
	if ( ! empty( $ent['same_as'] ) ) {
		$person['sameAs'] = $ent['same_as'];
	}

	// ContactPoint for direct freelance inquiries.
	if ( $ent['email'] !== '' || $ent['phone'] !== '' ) {
		$contact_point = [
			'@type'             => 'ContactPoint',
			'contactType'       => 'customer service',
			'availableLanguage' => [ 'French', 'English' ],
			'areaServed'        => [ 'BE', 'FR', 'LU', 'CH' ],
			'url'               => $home_url . '#contact',
		];
		if ( $ent['phone'] !== '' ) {
			$contact_point['telephone'] = $ent['phone'];
		}
		if ( $ent['email'] !== '' ) {
			$contact_point['email'] = $ent['email'];
		}
		$person['contactPoint'] = $contact_point;
	}
	$graph[] = $person;

	// 3. Organization / ProfessionalService (Grow Online)
	$org = [
		'@type'            => [ 'ProfessionalService', 'Organization' ],
		'@id'              => $ids['organization'],
		'name'             => $ent['org_name'],
		'alternateName'    => [ 'GO : Grow Online', 'Grow Online.be' ],
		'url'              => $ent['org_url'],
		'mainEntityOfPage' => $ent['org_url'],
		'description'      => __( 'Agence et activité freelance de développement web fondée par Julien Scheen en 2024 à Malmedy (Belgique) : conception de sites web sur-mesure, éthiques, éco-conçus, rapides et optimisés pour le référencement.', 'julienscheen' ),
		'foundingDate'     => '2024',
		'founder'          => [ '@id' => $ids['person'] ],
		'employee'         => [ '@id' => $ids['person'] ],
		'member'           => [ '@id' => $ids['person'] ],
		'address'          => [
			'@type'           => 'PostalAddress',
			'addressLocality' => 'Malmedy',
			'addressRegion'   => 'Wallonie',
			'addressCountry'  => 'BE',
		],
		'areaServed'       => [
			[
				'@type' => 'Country',
				'name'  => 'Belgique',
			],
			[
				'@type' => 'Country',
				'name'  => 'France',
			],
			[
				'@type' => 'Country',
				'name'  => 'Luxembourg',
			],
			[
				'@type' => 'Country',
				'name'  => 'Suisse',
			],
		],
		'makesOffer'   => [
			[
				'@type'       => 'Offer',
				'itemOffered' => [
					'@type'       => 'Service',
					'name'        => __( 'Création de sites web sur-mesure', 'julienscheen' ),
					'serviceType' => 'Web Development',
					'description' => __( 'Conception et développement de sites vitrines, portfolios et plateformes web sur-mesure rapides et accessibles.', 'julienscheen' ),
				],
			],
			[
				'@type'       => 'Offer',
				'itemOffered' => [
					'@type'       => 'Service',
					'name'        => __( 'Développement WordPress sur-mesure (ACF & Timber)', 'julienscheen' ),
					'serviceType' => 'WordPress Development',
					'description' => __( 'Développement de thèmes WordPress légers, modulaires et administrables sur-mesure sans surcharge de plugins.', 'julienscheen' ),
				],
			],
			[
				'@type'       => 'Offer',
				'itemOffered' => [
					'@type'       => 'Service',
					'name'        => __( 'Expériences interactives & optimisation SEO / performance', 'julienscheen' ),
					'serviceType' => 'Frontend & SEO Engineering',
					'description' => __( 'Interfaces interactives fluides (JavaScript, WebGL, animations soignées), Core Web Vitals et optimisation SEO/GEO.', 'julienscheen' ),
				],
			],
		],
	];
	if ( $ent['email'] !== '' ) {
		$org['email'] = $ent['email'];
	}
	if ( $ent['phone'] !== '' ) {
		$org['telephone'] = $ent['phone'];
	}
	if ( ! empty( $ent['org_logo'] ) ) {
		$org['logo'] = $ent['org_logo'];
	}
	if ( ! empty( $ent['org_image'] ) ) {
		$org['image'] = $ent['org_image'];
	}
	if ( ! empty( $ent['same_as'] ) ) {
		$org_host     = preg_replace( '/^www\./i', '', (string) wp_parse_url( $ent['org_url'], PHP_URL_HOST ) );
		$org_same_as  = array_values( array_filter( $ent['same_as'], function ( $u ) use ( $org_host ) {
			$h = preg_replace( '/^www\./i', '', (string) wp_parse_url( $u, PHP_URL_HOST ) );
			return $h !== '' && strcasecmp( $h, $org_host ) !== 0;
		} ) );
		if ( ! empty( $org_same_as ) ) {
			$org['sameAs'] = $org_same_as;
		}
	}
	$graph[] = $org;

	// Parse current page blocks for dynamic portfolio, FAQ, contact, and services nodes.
	$blocks_data = $meta['post_id'] > 0 ? js_seo_extract_blocks_data( $meta['post_id'] ) : [];

	// 4. WebPage / ProfilePage / CollectionPage / SearchResultsPage
	$webpage_types = is_front_page() ? [ 'ProfilePage', 'WebPage' ] : $meta['schema_type'];
	$webpage       = [
		'@type'       => $webpage_types,
		'@id'         => $webpage_id,
		'url'         => $page_url,
		'name'        => $meta['title'],
		'description' => $meta['description'],
		'isPartOf'    => [ '@id' => $ids['website'] ],
		'about'       => [ '@id' => $ids['person'] ],
		'inLanguage'  => $ent['lang_bcp47'],
	];

	if ( is_front_page() ) {
		$webpage['mainEntity'] = [ '@id' => $ids['person'] ];
		$webpage['speakable']  = [
			'@type'       => 'SpeakableSpecification',
			'cssSelector' => [
				'.hero-fp__title--mix',
				'.content-media__content .wysiwyg p.strong',
				'.references__item .preview__body h3',
			],
		];
	}

	if ( ! empty( $meta['og_image'] ) ) {
		$primary_img             = $meta['og_image'];
		$primary_img['@id']      = $page_url . '#primaryimage';
		$webpage['primaryImageOfPage'] = $primary_img;
	}
	if ( ! empty( $meta['published'] ) ) {
		$webpage['datePublished'] = $meta['published'];
	}
	if ( ! empty( $meta['modified'] ) ) {
		$webpage['dateModified'] = $meta['modified'];
	}
	if ( ! is_404() ) {
		$webpage['breadcrumb'] = [ '@id' => $crumb_id ];
	}

	$has_part = [];

	// 5. Dynamic Portfolio ItemList + CreativeWorks (from acf/references)
	if ( ! empty( $blocks_data['references'] ) ) {
		$portfolio_id = is_front_page() ? $ids['portfolio'] : ( $page_url . '#portfolio' );
		$list_items   = [];

		foreach ( $blocks_data['references'] as $idx => $ref ) {
			$work = [
				'@type'      => 'CreativeWork',
				'name'       => $ref['title'],
				'creator'    => [ '@id' => $ids['person'] ],
				'author'     => [ '@id' => $ids['person'] ],
				'inLanguage' => $ent['lang_bcp47'],
			];
			if ( $ref['desc'] !== '' ) {
				$work['description'] = $ref['desc'];
			}
			if ( $ref['date_iso'] !== '' ) {
				$work['dateCreated']   = $ref['date_iso'];
				$work['datePublished'] = $ref['date_iso'];
			}
			if ( $ref['date_year'] !== '' ) {
				$work['copyrightYear'] = (int) $ref['date_year'];
			}
			if ( $ref['context'] !== '' ) {
				$work['genre'] = $ref['context'];
			}
			if ( $ref['url'] !== '' ) {
				$work['url'] = $ref['url'];
			}
			if ( ! empty( $ref['image'] ) ) {
				$work['image'] = $ref['image'];
			}
			// Link projects delivered via Grow Online (founded in 2024) to #organization.
			$is_grow_online_ref = stripos( $ref['title'], 'Grow Online' ) !== false
				|| stripos( $ref['url'], 'grow-online.be' ) !== false;
			if ( $is_grow_online_ref || ( $ref['date_year'] !== '' && (int) $ref['date_year'] >= 2024 ) ) {
				$work['publisher'] = [ '@id' => $ids['organization'] ];
			}
			if ( $is_grow_online_ref ) {
				$work['about'] = [ '@id' => $ids['organization'] ];
			}

			$list_items[] = [
				'@type'    => 'ListItem',
				'position' => $idx + 1,
				'item'     => $work,
			];
		}

		$graph[] = [
			'@type'           => 'ItemList',
			'@id'             => $portfolio_id,
			'name'            => sprintf( __( 'Projets et réalisations de %s', 'julienscheen' ), $ent['person_name'] ),
			'numberOfItems'   => count( $list_items ),
			'itemListElement' => $list_items,
		];
		$has_part[] = [ '@id' => $portfolio_id ];
	}

	// 6. Contact potentialAction if acf/contact block is present
	if ( ! empty( $blocks_data['has_contact'] ) ) {
		$webpage['potentialAction'] = [
			'@type'     => 'CommunicateAction',
			'name'      => sprintf( __( 'Contacter %s', 'julienscheen' ), $ent['person_name'] ),
			'target'    => $page_url . '#contact',
			'recipient' => [ '@id' => $ids['person'] ],
		];
	}

	// 7. Dynamic FAQPage (if any block includes collapses repeater Q&As)
	if ( ! empty( $blocks_data['faqs'] ) ) {
		$faq_id    = $page_url . '#faq';
		$faq_items = [];
		foreach ( $blocks_data['faqs'] as $faq ) {
			$faq_items[] = [
				'@type'          => 'Question',
				'name'           => $faq['question'],
				'acceptedAnswer' => [
					'@type' => 'Answer',
					'text'  => $faq['answer'],
				],
			];
		}
		$graph[] = [
			'@type'      => 'FAQPage',
			'@id'        => $faq_id,
			'mainEntity' => $faq_items,
		];
		$has_part[] = [ '@id' => $faq_id ];
	}

	if ( ! empty( $has_part ) ) {
		$webpage['hasPart'] = $has_part;
	}
	$graph[] = $webpage;

	// 8. BlogPosting on single posts
	if ( is_singular( 'post' ) && $meta['post_id'] > 0 ) {
		$post      = get_post( $meta['post_id'] );
		$raw_body  = $post ? js_seo_clean_text( $post->post_content ) : '';
		$word_cnt  = $raw_body !== '' ? count( preg_split( '/\s+/u', $raw_body ) ) : 0;
		$article   = [
			'@type'            => 'BlogPosting',
			'@id'              => $page_url . '#article',
			'headline'         => js_seo_clean_text( get_the_title( $meta['post_id'] ) ),
			'description'      => $meta['description'],
			'mainEntityOfPage' => [ '@id' => $webpage_id ],
			'author'           => [ '@id' => $ids['person'] ],
			'publisher'        => [ '@id' => $ids['organization'] ],
			'inLanguage'       => $ent['lang_bcp47'],
		];
		if ( ! empty( $meta['published'] ) ) {
			$article['datePublished'] = $meta['published'];
		}
		if ( ! empty( $meta['modified'] ) ) {
			$article['dateModified'] = $meta['modified'];
		}
		if ( $word_cnt > 0 ) {
			$article['wordCount'] = $word_cnt;
		}
		if ( ! empty( $meta['og_image'] ) ) {
			$article['image'] = $meta['og_image'];
		}
		$graph[] = $article;
	}

	// 9. BreadcrumbList on all non-404 pages
	if ( ! is_404() ) {
		$crumbs = [
			[
				'@type'    => 'ListItem',
				'position' => 1,
				'name'     => __( 'Accueil', 'julienscheen' ),
				'item'     => $home_url,
			],
		];

		if ( ! is_front_page() ) {
			if ( is_singular( 'post' ) ) {
				$cats = get_the_category( $meta['post_id'] );
				if ( ! empty( $cats ) && ! is_wp_error( $cats ) ) {
					$crumbs[] = [
						'@type'    => 'ListItem',
						'position' => count( $crumbs ) + 1,
						'name'     => $cats[0]->name,
						'item'     => get_category_link( $cats[0]->term_id ),
					];
				}
				$crumbs[] = [
					'@type'    => 'ListItem',
					'position' => count( $crumbs ) + 1,
					'name'     => js_seo_clean_text( get_the_title( $meta['post_id'] ) ),
					'item'     => $page_url,
				];
			} elseif ( is_singular() && $meta['post_id'] > 0 ) {
				$ancestors = array_reverse( get_post_ancestors( $meta['post_id'] ) );
				foreach ( $ancestors as $anc_id ) {
					$crumbs[] = [
						'@type'    => 'ListItem',
						'position' => count( $crumbs ) + 1,
						'name'     => js_seo_clean_text( get_the_title( $anc_id ) ),
						'item'     => get_permalink( $anc_id ),
					];
				}
				$crumbs[] = [
					'@type'    => 'ListItem',
					'position' => count( $crumbs ) + 1,
					'name'     => js_seo_clean_text( get_the_title( $meta['post_id'] ) ),
					'item'     => $page_url,
				];
			} elseif ( is_archive() ) {
				$crumbs[] = [
					'@type'    => 'ListItem',
					'position' => count( $crumbs ) + 1,
					'name'     => js_seo_clean_text( get_the_archive_title() ),
					'item'     => $page_url,
				];
			} elseif ( is_search() ) {
				$crumbs[] = [
					'@type'    => 'ListItem',
					'position' => count( $crumbs ) + 1,
					'name'     => sprintf( __( 'Recherche : %s', 'julienscheen' ), get_search_query() ),
					'item'     => $page_url,
				];
			}
		}

		$graph[] = [
			'@type'           => 'BreadcrumbList',
			'@id'             => $crumb_id,
			'itemListElement' => $crumbs,
		];
	}

	return [
		'@context' => 'https://schema.org',
		'@graph'   => $graph,
	];
}

/**
 * Output the JSON-LD script in <head>.
 */
function js_seo_render_json_ld() {
	if ( ! apply_filters( 'js_seo_enable_schema', true ) ) {
		return;
	}

	$schema = js_seo_build_schema_graph();
	$json   = wp_json_encode( $schema, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP );
	if ( ! $json ) {
		return;
	}

	echo "\n<!-- Schema.org Structured Data (GEO/SEO) -->\n";
	echo '<script type="application/ld+json">' . $json . "</script>\n";
}
add_action( 'wp_head', 'js_seo_render_json_ld', 5 );

/**
 * Expose SEO & Microdata identifiers into Timber context for consistent Twig Microdata.
 */
function js_seo_add_timber_context( $context ) {
	$ent  = js_seo_get_site_entities();
	$meta = js_seo_get_current_page_meta();

	$context['seo'] = [
		'site_name'        => $ent['site_name'],
		'person_name'      => $ent['person_name'],
		'job_title'        => $ent['job_title'],
		'current_url'      => $meta['url'],
		'page_schema_type' => $meta['schema_type'],
		'webpage_id'       => $meta['url'] . '#webpage',
		'person_id'        => $ent['ids']['person'],
		'org_id'           => $ent['ids']['organization'],
		'org_name'         => $ent['org_name'],
		'org_url'          => $ent['org_url'],
		'website_id'       => $ent['ids']['website'],
		'portfolio_id'     => $ent['ids']['portfolio'],
	];

	return $context;
}
add_filter( 'timber/context', 'js_seo_add_timber_context', 20 );

/**
 * Serve a dynamic /llms.txt Markdown index for Generative Engine Optimization (GEO).
 * Follows the llmstxt.org specification and reflects live WP/ACF content automatically.
 */
function js_seo_serve_llms_txt() {
	$req_uri = isset( $_SERVER['REQUEST_URI'] ) ? (string) $_SERVER['REQUEST_URI'] : '';
	$path    = wp_parse_url( $req_uri, PHP_URL_PATH );
	if ( $path !== '/llms.txt' ) {
		return;
	}

	$ent    = js_seo_get_site_entities();
	$blocks = $ent['front_blocks'];
	$g      = $ent['g'];

	status_header( 200 );
	header( 'Content-Type: text/plain; charset=utf-8' );
	header( 'Cache-Control: public, max-age=3600' );

	$lines   = [];
	$lines[] = '# ' . $ent['person_name'] . ' — ' . $ent['job_title'];
	$lines[] = '';
	$lines[] = '> ' . $ent['site_description'];
	$lines[] = '';

	$lines[] = '## Identité & Positionnement';
	$lines[] = '- **Nom** : ' . $ent['person_name'];
	$lines[] = '- **Métier** : ' . $ent['job_title'];
	$lines[] = '- **Agence / Entreprise** : ' . $ent['org_name'] . ' (' . $ent['org_url'] . '), fondée et dirigée par ' . $ent['person_name'] . ' depuis 2024';
	$lines[] = '- **Localisation** : Malmedy, Wallonie, Belgique (interventions en Belgique francophone, France, Luxembourg et Suisse)';
	$lines[] = '- **Langues** : Français (fr-BE), Anglais';
	$lines[] = '- **Site officiel** : ' . $ent['home_url'];
	$lines[] = '';

	if ( ! empty( $blocks['sections'] ) ) {
		$lines[] = '## Présentation';
		foreach ( $blocks['sections'] as $sec ) {
			$heading = trim( ( $sec['kicker'] !== '' ? $sec['kicker'] . ' — ' : '' ) . $sec['title'] );
			if ( $heading !== '' ) {
				$lines[] = '### ' . $heading;
			}
			if ( $sec['body'] !== '' ) {
				$lines[] = $sec['body'];
			}
			$lines[] = '';
		}
	}

	$lines[] = '## Expertises & Services';
	$lines[] = '- Création de sites web sur-mesure (sites vitrines, portfolios, plateformes métiers)';
	$lines[] = '- Développement WordPress sur-mesure (ACF Pro, Timber / Twig, architecture légère)';
	$lines[] = '- Développement front-end interactif (JavaScript, animations fluides, WebGL, HTML5, SCSS)';
	$lines[] = '- Optimisation des performances (Core Web Vitals), éco-conception, SEO technique et GEO';
	$lines[] = '';

	if ( ! empty( $blocks['references'] ) ) {
		$lines[] = '## Projets & Réalisations';
		foreach ( $blocks['references'] as $ref ) {
			$meta_bits = array_filter( [ $ref['date_iso'], $ref['context'] ] );
			$meta_str  = ! empty( $meta_bits ) ? ' (' . implode( ' · ', $meta_bits ) . ')' : '';
			$desc_str  = $ref['desc'] !== '' ? ' : ' . $ref['desc'] : '';
			if ( $ref['url'] !== '' ) {
				$lines[] = '- [' . $ref['title'] . '](' . $ref['url'] . ')' . $meta_str . $desc_str;
			} else {
				$lines[] = '- **' . $ref['title'] . '**' . $meta_str . $desc_str;
			}
		}
		$lines[] = '';
	}

	$lines[] = '## Contact';
	if ( $ent['email'] !== '' ) {
		$lines[] = '- **Email** : ' . $ent['email'];
	}
	if ( $ent['phone'] !== '' ) {
		$lines[] = '- **Téléphone** : ' . $ent['phone'];
	}
	$lines[] = '- **Formulaire de contact** : ' . $ent['home_url'] . '#contact';
	$lines[] = '- **Grow Online** : ' . $ent['org_url'];
	$lines[] = '';

	$lines[] = '## Pages & Ressources';
	$lines[] = '- [Accueil & Portfolio](' . $ent['home_url'] . ')';
	if ( ! empty( $g['legal_notice_link']['url'] ) ) {
		$lines[] = '- [Mentions légales](' . esc_url_raw( $g['legal_notice_link']['url'] ) . ')';
	}
	if ( ! empty( $g['privacy_policy_link']['url'] ) ) {
		$lines[] = '- [Politique de confidentialité](' . esc_url_raw( $g['privacy_policy_link']['url'] ) . ')';
	}
	$lines[] = '- [Sitemap XML](' . $ent['home_url'] . 'wp-sitemap.xml)';

	echo implode( "\n", $lines ) . "\n";
	exit;
}
add_action( 'parse_request', 'js_seo_serve_llms_txt', 1 );
