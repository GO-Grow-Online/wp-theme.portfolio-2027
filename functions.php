<?php
/**
 * Timber starter-theme
 * https://github.com/timber/starter-theme
 */

// Load Composer dependencies.
require_once __DIR__ . '/vendor/autoload.php';

/**
 * Include theme functions in separate files for better organization.
 */
foreach ( glob( __DIR__ . '/inc/*.php' ) as $file ) {
    require_once $file;
}

///////////////////////////////
//// INIT THEME SETTINGS /////
///////////////////////////////


use Timber\Site;

class StarterSite extends Site {
    public function __construct() {
        // Add theme supports
        add_action( 'after_setup_theme', [ $this, 'theme_supports' ] );

        // Add Timber context
        add_filter( 'timber/context', [ $this, 'add_to_context' ] );
        
        // Add Twig customizations
        add_filter( 'timber/twig', [ $this, 'add_to_twig' ] );
        add_filter( 'timber/twig/environment/options', [ $this, 'update_twig_environment_options' ] );

        // Register ACF blocks
        add_action( 'init', [ $this, 'register_acf_blocks' ] );

        parent::__construct();
    }

    public function theme_supports() {
        add_theme_support( 'automatic-feed-links' );
        add_theme_support( 'title-tag' );
        add_theme_support( 'post-thumbnails' );
        add_theme_support( 'html5', [ 'comment-form', 'comment-list', 'gallery', 'caption' ] );
        add_theme_support( 'menus' );
    }

    public function add_to_context( $context ) {
        $context['menu'] = Timber::get_menu();

        if (function_exists('get_fields')) {
            $context['g'] = get_fields('options');
        }

        // Cookie consent & GTM settings
        if ( function_exists( 'js_get_cookies_config' ) ) {
            $cookies_config           = js_get_cookies_config();
            $context['gtm_id']        = $cookies_config['gtm_id'];
            $context['cookies_ttl']   = $cookies_config['ttl_days'];
            $context['cookies_cfg']   = $cookies_config['cookies_cfg'];
            $context['cookies_types'] = $cookies_config['cookies_types'];
        }
        $context['site'] = $this;

        return $context;
    }

	// Add functions here
    public function add_to_twig( $twig ) {
        $twig->addFunction( new Twig\TwigFunction( 'get_archive_link', 'get_archive_link' ) );
        $twig->addFunction( new Twig\TwigFunction( 'fa_icon', 'fa_icon' ) );

        if ( function_exists('get_svg') ) {
            $twig->addFunction( new Twig\TwigFunction( 'get_svg', 'get_svg' ) );
        }else{
            function get_svg() { echo '<span class="admin-msg">' . __('get_svg is not defined. Please activate media renderer', 'Non editable strings') . '</span>'; }
        }

        if ( function_exists('render_image') ) {
            $twig->addFunction( new Twig\TwigFunction( 'render_image', 'render_image' ) );
        }else{
            function render_image() { echo '<span class="admin-msg">' . __('render_image is not defined. Please activate media renderer', 'Non editable strings') . '</span>'; }
        }

        if ( function_exists('render_video') ) {
            $twig->addFunction( new Twig\TwigFunction( 'render_video', 'render_video' ) );
        }else{
            function render_video() { echo '<span class="admin-msg">' . __('render_video is not defined. Please activate media renderer', 'Non editable strings') . '</span>'; }
        }
        
        return $twig;		
    }

    public function update_twig_environment_options( $options ) {
        return $options;
    }

    public function register_acf_blocks() {
		add_filter( 'should_load_separate_core_block_assets', '__return_true' );

        // Auto-discovery of blocks in assets/acf-blocks/
        $blocks_dirs = glob( __DIR__ . '/assets/acf-blocks/*/*', GLOB_ONLYDIR );

        if ( ! empty( $blocks_dirs ) ) {
            foreach ( $blocks_dirs as $block_dir ) {
                register_block_type( $block_dir );
            }
        }
    }
}

Timber\Timber::init();
Timber::$dirname = [ 'twig' ];
new StarterSite();




///////////////////////////
//// UTILITY FUNCTIONS ////
///////////////////////////

// Global callback for rendering all ACF blocks
function my_acf_block_render_callback( $block, $content = '', $is_preview = false, $post_id = 0 ) {
    $context = Timber::context();
    $context['b_prop'] = $block;
    $context['b'] = get_fields();
    $context['is_preview'] = $is_preview;

    
    // Extract the block name (e.g. "acf/heading-fp" becomes "heading-fp")
    $slug = str_replace( 'acf/', '', $block['name'] );
        
    // Try to find the corresponding twig template
    Timber::render( "twig/acf-blocks/{$slug}.twig", $context );
}


// Render any guteberg block by its post ID
function render_gutenberg_block($block_id) {

    if (empty($block_id)) { 
        echo "<span class='admin-msg'>No ID was given in render_block.</span>"; 
        return; 
    }
    
    $block_content = get_post($block_id)->post_content;
    
    if (empty($block_content)) { 
        echo "<span class='admin-msg'>No content was found with the ID : " . $block_id . ".</span>"; 
        return; 
    }

	$parsed_blocks = parse_blocks( $block_content );

	if ( $parsed_blocks ) {
		foreach ( $parsed_blocks as $block ) {
			echo render_block( $block );
		}
	}
}

// Enqueue app.js + jquey
function my_theme_enqueue_scripts() {
    wp_enqueue_script('main-js', get_template_directory_uri() . '/assets/js/app.js', array('jquery'), '1.0', true);

    
    // Comment this function if you DONT need ajax functions
    wp_localize_script('main-js', 'my_ajax_object', array(
        'ajax_url' => admin_url('admin-ajax.php'),
        'nonce'    => wp_create_nonce('filter_nonce')
    ));
}
add_action('wp_enqueue_scripts', 'my_theme_enqueue_scripts');


// Comment this function if you DONT need ajax archives
function update_archive() {
    
    check_ajax_referer('filter_nonce', 'security');

    // Vérifications de base (inchangées)
    if ( !isset($_POST['post_type']) ) {
        wp_send_json_error(['message' => 'Post type manquant.']);
        wp_die();
    }
    if ( !isset($_POST['parent_term']) ) {
        wp_send_json_error(['message' => 'ID parente manquante.']);
        wp_die();
    }
    
    $context = Timber::context();
    $context['post_type'] = $_POST['post_type'];

    $args = array(
        'post_type'      => $_POST['post_type'],
        'posts_per_page' => -1,
        'orderby'        => 'title',
        'order'          => 'ASC',
        'tax_query'      => array(
            'relation' => 'AND',
        )
    );

    $is_filtered = false;

    if ( isset($_POST['filter_categorie']) && $_POST['filter_categorie'] != 'all' ) {
        $args['tax_query'][] = array(
            'taxonomy' => 'categorie',
            'terms'    => $_POST['filter_categorie'],
            'field'    => 'slug',
        );
        $is_filtered = true;
    }

    if ( isset($_POST['filter_localisation']) && $_POST['filter_localisation'] != 'all' ) {
        $args['tax_query'][] = array(
            'taxonomy' => 'lieu',
            'terms'    => $_POST['filter_localisation'],
            'field'    => 'slug',
        );
        $is_filtered = true;
    }

    if ( !$is_filtered && $_POST['post_type'] == "produit") {
        $args['tax_query'] = array(
            array(
                'taxonomy' => 'categorie',
                'terms'    => $_POST['parent_term'],
                'field'    => 'term_id',
            )
        );
    }

    $context['posts'] = Timber::get_posts($args);
    $html_data = Timber::compile('twig/ajax/archive.twig', $context);

    wp_send_json_success($html_data);
    wp_die();
}

add_action('wp_ajax_update_archive', 'update_archive');
add_action('wp_ajax_nopriv_update_archive', 'update_archive');



function fa_icon($icon_unicode, $size = "") {
    $file_path = get_stylesheet_directory() . '/assets/static/fa/' . sanitize_file_name(preg_replace('/\.svg$/i', '', $icon_unicode)) . '.svg';
    if (!file_exists($file_path)) {
        return '';
    }

    $svg   = file_get_contents($file_path);
    $classes = !empty($size) ? "icon--" . $size : " "; 
    return sprintf(
        '<span class="icon %s" aria-hidden="true">%s</span>',
        $classes,
        $svg
    );
}

// Easely display archive's link
function get_archive_link($slug) {
	return get_post_type_archive_link($slug);
}

// Image formats
// add_image_size( 'card-thumbnail', 550, 550, false );


//////////////////////////////
//// ADMIN CUSTOMIZATIONS ////
//////////////////////////////

function custom_login_logo() {
    $logo = get_field( 'logo', 'option' );
    if ( $logo ) {
        echo '<style>
            .login h1 a { background-image: url(' . esc_url( $logo['url'] ) . ') !important; background-size: contain; }
        </style>';
    }
}
add_action( 'login_head', 'custom_login_logo' );

function admin_assets() {
    wp_enqueue_style( 'main', get_template_directory_uri() . '/assets/css/admin-styles.css' );
	wp_enqueue_style( 'admin-css', get_template_directory_uri() . '/assets/css/admin-style.css' );
	wp_enqueue_style( 'gutenberg-css', get_template_directory_uri() . '/assets/css/gutenberg-styles.css' );
	wp_enqueue_style( 'wp-editor-ui', get_template_directory_uri() . '/assets/css/wp-editor-ui.css' );
}
add_action( 'admin_enqueue_scripts', 'admin_assets' );